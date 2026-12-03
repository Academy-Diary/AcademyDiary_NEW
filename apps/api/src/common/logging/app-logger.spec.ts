import { DrizzleQueryError } from 'drizzle-orm';

import { createRequestContext, runWithRequestContext } from '../request-context/request-context.js';
import {
  AppLogger,
  classInstanceLabel,
  LOG_PREPARE_FAILED,
  MAX_REDACT_DEPTH,
  NESTED_CIRCULAR,
  NESTED_GETTER,
  NESTED_TOO_DEEP,
  NESTED_UNREADABLE,
  redactNestedErrors,
} from './app-logger.js';

function capture(run: () => void): string {
  const chunks: string[] = [];
  const out = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => (chunks.push(String(chunk)), true));
  const err = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => (chunks.push(String(chunk)), true));
  try {
    run();
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
  return chunks.join('');
}

describe('AppLogger', () => {
  it('JSON 형식: 요청 안이면 params.requestId가 붙고 한 줄', () => {
    const logger = new AppLogger('json');
    const context = createRequestContext();
    const text = capture(() => runWithRequestContext(context, () => logger.log('메시지', { a: 1 }, 'Ctx')));
    const lines = text.trim().split('\n');
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, any>;
    expect(parsed).toMatchObject({ level: 'log', message: '메시지', context: 'Ctx', params: { requestId: context.requestId, a: 1 } });
  });

  it('요청 밖이면 requestId 없음, error도 params로', () => {
    const logger = new AppLogger('json');
    const parsed = JSON.parse(capture(() => logger.error('실패', { code: 'X' }, 'Ctx')).trim()) as Record<string, any>;
    expect(parsed).toMatchObject({ level: 'error', params: { code: 'X' } });
    expect(parsed.params.requestId).toBeUndefined();
  });

  it('text 형식도 요청 ID를 한 줄에 포함', () => {
    const logger = new AppLogger('text');
    const context = createRequestContext();
    const text = capture(() => runWithRequestContext(context, () => logger.log('메시지', 'Ctx')));
    expect(text.trim().split('\n')).toHaveLength(1);
    expect(text).toContain(context.requestId);
  });

  it('Error를 직접 받으면(Nest 내부 logger.error(err)) 원문 대신 요약 — SQL·params·메시지 없음 (QA B3-2)', () => {
    const logger = new AppLogger('json');
    const cause = Object.assign(new Error("Duplicate entry 'kim@example.com' for key 'uq'"), { errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' });
    const error = new DrizzleQueryError('insert into user (email) values (?)', ['kim@example.com'], cause);
    const text = capture(() => logger.error(error));
    const parsed = JSON.parse(text.trim()) as Record<string, any>;
    expect(parsed.message).toBe('처리되지 않은 오류 (DrizzleQueryError)');
    expect(parsed.params.error).toEqual({ name: 'DrizzleQueryError', db: { name: 'Error', errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' } });
    for (const banned of ['kim@example.com', 'insert', 'params:', 'Duplicate']) {
      expect(text).not.toContain(banned);
    }
  });

  it('text 형식도 같고, params 안의 Error·스택 문자열 인자도 정리된다', () => {
    const logger = new AppLogger('text');
    const secret = new Error('secret-010-1234-5678');
    const text = capture(() => {
      logger.error(secret);
      logger.warn('경고', { error: secret }, 'Ctx');
      logger.error('실패', `Error: secret-010-1234-5678\n    at fn (file.js:1:2)`, 'Ctx');
    });
    expect(text).not.toContain('secret-010-1234-5678');
    expect(text).toContain('at fn (file.js:1:2)');
  });

  describe('중첩 Error 정리 (agy B4 #2)', () => {
    const secretError = () =>
      new DrizzleQueryError('insert into user (email) values (?)', ['kim@example.com'], Object.assign(new Error("Duplicate entry 'kim@example.com'"), { errno: 1062, code: 'ER_DUP_ENTRY' }));
    const banned = ['kim@example.com', 'insert into', 'Duplicate', 'secret-010-1234-5678'];

    it.each(['json', 'text'] as const)('params의 plain object·배열 안 Error도 요약된다 (%s)', (format) => {
      const logger = new AppLogger(format);
      const text = capture(() =>
        logger.error('실패', { detail: { inner: secretError() }, list: [new Error('secret-010-1234-5678'), { deep: [secretError()] }] }, 'Ctx'),
      );
      for (const word of banned) {
        expect(text).not.toContain(word);
      }
      expect(text).toContain('ER_DUP_ENTRY');
    });

    it('메시지 자리의 plain object·배열 안 Error도 요약된다', () => {
      const logger = new AppLogger('json');
      const text = capture(() => logger.log({ nested: { error: secretError() } }));
      for (const word of banned) {
        expect(text).not.toContain(word);
      }
    });

    it('params.error가 있어도 메시지 Error 요약을 덮어쓰지 않는다 → messageError', () => {
      const logger = new AppLogger('json');
      const text = capture(() => logger.error(secretError(), { error: { reason: '호출자 값' } }));
      const parsed = JSON.parse(text.trim()) as Record<string, any>;
      expect(parsed.params.error).toEqual({ reason: '호출자 값' });
      expect(parsed.params.messageError).toMatchObject({ name: 'DrizzleQueryError', db: { errno: 1062 } });
    });

    it('params.error 자리의 Error와 메시지 Error가 함께 남는다', () => {
      const logger = new AppLogger('json');
      const text = capture(() => logger.error(new TypeError('secret-010-1234-5678'), { error: secretError() }));
      const parsed = JSON.parse(text.trim()) as Record<string, any>;
      expect(parsed.params.error).toMatchObject({ name: 'DrizzleQueryError' });
      expect(parsed.params.messageError).toMatchObject({ name: 'TypeError' });
      expect(text).not.toContain('secret-010-1234-5678');
    });

    it('순환 참조는 표식으로 바꾸고 로그가 실패하지 않는다, 형제 위치의 같은 객체는 순환이 아니다', () => {
      const loop: Record<string, unknown> = { name: 'a' };
      loop.self = loop;
      const shared = { error: new Error('secret-010-1234-5678') };
      const result = redactNestedErrors({ loop, x: shared, y: shared }) as Record<string, any>;
      expect(result.loop.self).toBe(NESTED_CIRCULAR);
      expect(result.x.error).toMatchObject({ name: 'Error' });
      expect(result.y.error).toMatchObject({ name: 'Error' });
      const logger = new AppLogger('json');
      expect(() => capture(() => logger.warn('순환', { loop }))).not.toThrow();
    });

    it(`깊이 ${MAX_REDACT_DEPTH}을 넘는 값은 통째로 생략 (그 안의 Error도 새지 않는다)`, () => {
      let value: unknown = { error: new Error('secret-010-1234-5678') };
      for (let i = 0; i < MAX_REDACT_DEPTH + 2; i++) value = [value];
      const text = JSON.stringify(redactNestedErrors(value));
      expect(text).toContain(NESTED_TOO_DEEP);
      expect(text).not.toContain('secret-010-1234-5678');
    });

    it('원본을 바꾸지 않고, plain object·배열이 아닌 값은 그대로 둔다', () => {
      const error = new Error('x');
      const input = { error, date: new Date(0), n: 1, s: 'v', nil: null };
      const result = redactNestedErrors(input) as Record<string, unknown>;
      expect(input.error).toBe(error);
      expect(result.date).toBe(input.date);
      expect(result).toMatchObject({ n: 1, s: 'v', nil: null });
    });
  });

  describe('Map·Set·클래스 인스턴스 (QA B5 Y1)', () => {
    const dbError = () =>
      Object.assign(new Error("Duplicate entry 'kim@example.com'"), { errno: 1062, code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry 'kim@example.com'" });
    class Holder {
      constructor(readonly err: Error) {}
    }

    it.each(['json', 'text'] as const)('Map(키·값)·Set 안 Error는 요약, 클래스 인스턴스는 [객체: 이름] (%s)', (format) => {
      const logger = new AppLogger(format);
      const text = capture(() =>
        logger.error('m', { m: new Map<unknown, unknown>([['k', dbError()], [dbError(), 1]]), s: new Set([dbError()]), h: new Holder(dbError()) }, 'Ctx'),
      );
      expect(text).not.toContain('kim@example.com');
      expect(text).not.toContain('Duplicate');
      expect(text).toContain('ER_DUP_ENTRY');
      expect(text).toContain(classInstanceLabel('Holder'));
    });

    it('Map·Set은 같은 종류의 사본, Date·RegExp는 그대로, Buffer·URL 등은 이름만', () => {
      const date = new Date(0);
      const result = redactNestedErrors({
        m: new Map([['a', 1]]),
        s: new Set([1]),
        date,
        re: /x/,
        buf: Buffer.from('secret'),
        url: new URL('mysql://u:pw@127.0.0.1:3307/db'),
      }) as Record<string, unknown>;
      expect(result.m).toEqual(new Map([['a', 1]]));
      expect(result.s).toEqual(new Set([1]));
      expect(result.date).toBe(date);
      expect(result.re).toEqual(/x/);
      expect(result.buf).toBe(classInstanceLabel('Buffer'));
      expect(result.url).toBe(classInstanceLabel('URL'));
    });

    it('Map 안 순환·깊이 제한도 적용된다', () => {
      const map = new Map<string, unknown>();
      map.set('self', map);
      expect((redactNestedErrors(map) as Map<string, unknown>).get('self')).toBe(NESTED_CIRCULAR);
      let deep: unknown = new Error('secret-010-1234-5678');
      for (let i = 0; i < MAX_REDACT_DEPTH + 1; i++) deep = new Set([deep]);
      expect(JSON.stringify([...(redactNestedErrors(deep) as Set<unknown>)])).not.toContain('secret');
    });
  });

  describe('로그 호출은 던지지 않는다 (QA B5 Y2)', () => {
    const throwing = () => ({
      get bad(): unknown {
        throw new Error('boom');
      },
    });

    it.each(['json', 'text'] as const)('중첩·최상위 getter가 던져도 로그가 남고 getter는 불리지 않는다 (%s)', (format) => {
      const logger = new AppLogger(format);
      const getter = vi.fn(() => 'secret-getter-value');
      const top = Object.defineProperty({ ok: 1 }, 'lazy', { get: getter, enumerable: true });
      let text = '';
      expect(() => {
        text = capture(() => {
          logger.warn('중첩', { o: throwing() }, 'Ctx');
          logger.warn('최상위', throwing(), 'Ctx');
          logger.error('최상위', top, 'Ctx');
          logger.log(throwing());
        });
      }).not.toThrow();
      expect(getter).not.toHaveBeenCalled();
      expect(text).toContain(NESTED_GETTER);
      expect(text).not.toContain('boom');
      expect(text).not.toContain('secret-getter-value');
    });

    it('배열의 getter 원소·심볼 키도 getter를 부르지 않고, 심볼 키 안 Error도 요약된다', () => {
      const array: unknown[] = [1];
      Object.defineProperty(array, 1, { get: () => { throw new Error('boom'); }, enumerable: true });
      const sym = Symbol('s');
      const result = redactNestedErrors({ array, [sym]: new Error('secret-010-1234-5678') }) as Record<PropertyKey, any>;
      expect(result.array).toEqual([1, NESTED_GETTER]);
      expect(result[sym]).toMatchObject({ name: 'Error' });
    });

    it('Proxy 트랩·요약 실패도 그 자리만 표식으로 바꾼다', () => {
      const hostile = new Proxy({}, { ownKeys: () => { throw new Error('boom'); } });
      expect(redactNestedErrors({ p: hostile })).toEqual({ p: NESTED_UNREADABLE });
      const weird = new Error('secret-010-1234-5678');
      Object.defineProperty(weird, 'cause', { get: () => { throw new Error('boom'); } });
      const logger = new AppLogger('json');
      let text = '';
      expect(() => (text = capture(() => logger.error(weird)))).not.toThrow();
      expect(text).not.toContain('secret-010-1234-5678');
    });

    it('정리·출력이 모두 실패해도 던지지 않고 고정 문구만 남긴다', () => {
      const logger = new AppLogger('json');
      const hostileMessage = new Proxy({}, { getPrototypeOf: () => { throw new Error('boom'); } });
      let text = '';
      expect(() => (text = capture(() => logger.log(hostileMessage)))).not.toThrow();
      expect(text).toContain(LOG_PREPARE_FAILED);
    });
  });
});
