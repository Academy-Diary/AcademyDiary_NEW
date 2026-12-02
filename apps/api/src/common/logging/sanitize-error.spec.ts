import { inspect } from 'node:util';

import { DrizzleQueryError } from 'drizzle-orm';

import { errorName, stackFramesOnly, summarizeErrorForLog } from './sanitize-error.js';

const SECRET_EMAIL = 'kim.secret@example.com';

/** 실제 mysql2 1062 오류와 같은 모양 */
function duplicateEntryError() {
  return Object.assign(new Error(`Duplicate entry '${SECRET_EMAIL}' for key 'uq_user_email'`), {
    code: 'ER_DUP_ENTRY',
    errno: 1062,
    sqlState: '23000',
    sqlMessage: `Duplicate entry '${SECRET_EMAIL}' for key 'uq_user_email'`,
    sql: `insert into user (email, phone) values ('${SECRET_EMAIL}', '010-9876-5432')`,
  });
}

const dump = (value: unknown) => inspect(value, { depth: 10, showHidden: true });

describe('summarizeErrorForLog (QA Q-1)', () => {
  it('DrizzleQueryError(params에 이메일·전화) → 이름 + errno·code·sqlState만', () => {
    const error = new DrizzleQueryError(
      'insert into `user` (`email`, `phone`) values (?, ?)',
      [SECRET_EMAIL, '010-9876-5432'],
      duplicateEntryError(),
    );
    expect(error.message).toContain(SECRET_EMAIL); // 전제: 원문에는 값이 있다
    const summary = summarizeErrorForLog(error);
    expect(summary).toEqual({
      name: 'DrizzleQueryError',
      db: { name: 'Error', errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' },
    });
    const text = dump(summary);
    for (const banned of [SECRET_EMAIL, '010-9876-5432', 'insert', 'Duplicate entry', 'params', 'Failed query']) {
      expect(text).not.toContain(banned);
    }
  });

  it('mysql2 오류 단독 → sqlMessage·sql·message 없음', () => {
    const summary = summarizeErrorForLog(duplicateEntryError());
    expect(summary).toEqual({ name: 'Error', db: { name: 'Error', errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' } });
  });

  it('우리 오류의 cause 체인 깊이 있는 DB 오류도 DB 규칙 (스택 없음)', () => {
    const wrapped = new Error('서비스 처리 실패', { cause: new Error('중간', { cause: duplicateEntryError() }) });
    const summary = summarizeErrorForLog(wrapped);
    expect(summary.db?.errno).toBe(1062);
    expect(summary.stack).toBeUndefined();
  });

  it('Node 시스템 오류(접속 주소가 메시지에) → code·errno만', () => {
    const error = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:3306'), { code: 'ECONNREFUSED', errno: -61 });
    expect(dump(summarizeErrorForLog(error))).not.toContain('10.0.0.5');
  });

  it('풀 고정 문구 → poolError', () => {
    expect(summarizeErrorForLog(new Error('Queue limit reached.'))).toEqual({ name: 'Error', poolError: 'QUEUE_LIMIT' });
  });

  it('그 밖 오류 → 이름 + 스택 프레임만 (여러 줄 메시지 제거)', () => {
    const error = new SyntaxError('Unexpected token in "secret-body-value"\nsecond line 010-1111-2222');
    const summary = summarizeErrorForLog(error);
    expect(summary.name).toBe('SyntaxError');
    expect(summary.stack).toMatch(/^\s+at /);
    expect(dump(summary)).not.toContain('secret-body-value');
    expect(dump(summary)).not.toContain('010-1111-2222');
    expect(summary.message).toBeUndefined();
  });

  it('응답 직렬화 실패(Nest 고정 접두사)는 메시지를 남긴다', () => {
    const summary = summarizeErrorForLog(new Error('Serialization failed: Invalid input: expected number, received string'));
    expect(summary.message).toBe('Serialization failed: Invalid input: expected number, received string');
  });

  it('Error가 아닌 값·순환 cause', () => {
    expect(summarizeErrorForLog('boom')).toEqual({ name: 'string' });
    expect(summarizeErrorForLog(null)).toEqual({ name: 'null' });
    const a = new Error('a') as Error & { cause?: unknown };
    const b = new Error('b', { cause: a });
    a.cause = b;
    expect(summarizeErrorForLog(a).name).toBe('Error');
  });
});

describe('DB 태그 판별 (agy 1·3)', () => {
  it('5xx AppException의 code는 DB 태그가 아니다 — cause의 DB 오류를 찾는다', async () => {
    const { AppException } = await import('../errors/app-exception.js');
    const summary = summarizeErrorForLog(new AppException('UPSTREAM_ERROR', { cause: duplicateEntryError() }));
    expect(summary).toEqual({ name: 'AppException', db: { name: 'Error', errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' } });
  });

  it('cause 없는 5xx AppException → 스택 프레임이 남는다', async () => {
    const { AppException } = await import('../errors/app-exception.js');
    const summary = summarizeErrorForLog(new AppException('INTERNAL_ERROR'));
    expect(summary.db).toBeUndefined();
    expect(summary.stack).toMatch(/^ {4}at /);
  });

  it('Node 내부 ERR_* code·임의 code 문자열은 DB 태그가 아니다 (메시지 없이 스택만)', () => {
    const nodeError = Object.assign(new TypeError('The "x" argument must be ... Received "secret"'), { code: 'ERR_INVALID_ARG_TYPE' });
    const summary = summarizeErrorForLog(nodeError);
    expect(summary.db).toBeUndefined();
    expect(dump(summary)).not.toContain('secret');
    expect(summarizeErrorForLog(Object.assign(new Error('x'), { code: 'some-lib-code' })).db).toBeUndefined();
  });

  it('AggregateError.errors 안의 시스템 오류도 찾는다', () => {
    const aggregate = new AggregateError(
      [
        Object.assign(new Error('connect ECONNREFUSED ::1:3307'), { code: 'ECONNREFUSED', errno: -61 }),
        Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3307'), { code: 'ECONNREFUSED', errno: -61 }),
      ],
      '',
    );
    const summary = summarizeErrorForLog(aggregate);
    expect(summary).toEqual({ name: 'AggregateError', db: { name: 'Error', errno: -61, code: 'ECONNREFUSED' } });
    expect(dump(summary)).not.toContain('3307');
  });
});

describe('헬퍼', () => {
  it('stackFramesOnly: 머리(이름: 메시지)를 먼저 자르고 V8 프레임 줄만', () => {
    const error = new Error('secret\nline2');
    error.stack = 'Error: secret\nline2\n    at a (x.js:1:1)\n    at b (y.js:2:2)\n    at async c (node:internal/x:3:4)';
    expect(stackFramesOnly(error)).toBe('    at a (x.js:1:1)\n    at b (y.js:2:2)\n    at async c (node:internal/x:3:4)');
    expect(stackFramesOnly('not an error')).toBeUndefined();
  });

  it('stackFramesOnly: 메시지 안의 "    at ..." 줄은 통과하지 않는다 (agy 7)', () => {
    const error = new Error('bad input\n    at secret-010-1234-5678 (evil.js:1:1)');
    const frames = stackFramesOnly(error)!;
    expect(frames).not.toContain('secret-010-1234-5678');
    expect(frames).toMatch(/^ {4}at /);
  });

  it('errorName: name 없는 하위 클래스는 생성자 이름', () => {
    class CustomError extends Error {}
    expect(errorName(new CustomError('x'))).toBe('CustomError');
    expect(errorName(new TypeError('x'))).toBe('TypeError');
  });
});
