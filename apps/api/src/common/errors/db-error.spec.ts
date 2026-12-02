import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { DrizzleQueryError } from 'drizzle-orm';

import { classifyPoolMessage, isDbUnavailableError, POOL_ERROR_MESSAGES } from './db-error.js';

const mysql2Root = dirname(createRequire(import.meta.url).resolve('mysql2/package.json'));
const mysql2Source = (file: string) => readFileSync(join(mysql2Root, file), 'utf8');

describe('mysql2 풀 고정 문구 (QA B2-4) — 문구가 바뀌면 이 테스트가 실패해 판별 갱신을 알린다', () => {
  it('설치된 mysql2 3.24.6 소스에 같은 문구가 있다', () => {
    const version = (JSON.parse(mysql2Source('package.json')) as { version: string }).version;
    expect(version).toBe('3.24.6'); // 버전이 바뀌면 아래 문구를 다시 확인할 것
    const pool = mysql2Source('lib/base/pool.js');
    expect(pool).toContain(`new Error('${POOL_ERROR_MESSAGES.QUEUE_LIMIT}')`);
    expect(pool).toContain(`new Error('${POOL_ERROR_MESSAGES.POOL_CLOSED}')`);
    expect(mysql2Source('lib/base/connection.js')).toContain(`"${POOL_ERROR_MESSAGES.CONNECTION_CLOSED}"`);
  });

  it('정확히 같은 문구의 일반 Error만 (code·errno가 있거나 하위 클래스면 아님)', () => {
    expect(classifyPoolMessage(new Error('Queue limit reached.'))).toBe('QUEUE_LIMIT');
    expect(classifyPoolMessage(new Error('Pool is closed.'))).toBe('POOL_CLOSED');
    expect(classifyPoolMessage(new Error('Queue limit reached'))).toBeUndefined();
    expect(classifyPoolMessage(Object.assign(new Error('Pool is closed.'), { code: 'X' }))).toBeUndefined();
    expect(classifyPoolMessage(new TypeError('Pool is closed.'))).toBeUndefined();
  });
});

describe('isDbUnavailableError → 503', () => {
  const driver = (props: Record<string, unknown>) => Object.assign(new Error('raw message'), props);

  it.each([
    ['ECONNREFUSED', { code: 'ECONNREFUSED', errno: -61 }],
    ['ETIMEDOUT', { code: 'ETIMEDOUT' }],
    ['PROTOCOL_CONNECTION_LOST', { code: 'PROTOCOL_CONNECTION_LOST', fatal: true }],
    ['1040 연결 수 초과', { errno: 1040, code: 'ER_CON_COUNT_ERROR' }],
    ['1203 사용자 연결 수 초과', { errno: 1203 }],
    ['1969 max_statement_time 초과 (code 없음)', { errno: 1969, sqlState: '70100' }],
    ['1205 잠금 대기 시간 초과 (사용자 결정 2026-12-02)', { errno: 1205, code: 'ER_LOCK_WAIT_TIMEOUT', sqlState: 'HY000' }],
    ['1053 서버 종료 중', { errno: 1053, code: 'ER_SERVER_SHUTDOWN' }],
    ['1927 연결 끊김', { errno: 1927 }],
  ])('%s', (_label, props) => {
    expect(isDbUnavailableError(driver(props))).toBe(true);
    // Drizzle이 감싼 경우(cause)도
    expect(isDbUnavailableError(new DrizzleQueryError('SELECT ?', [1], driver(props)))).toBe(true);
  });

  it('AggregateError.errors 안의 연결 오류 → 503 (agy 3, Node autoSelectFamily)', () => {
    const aggregate = new AggregateError([driver({ code: 'ECONNREFUSED' }), driver({ code: 'ETIMEDOUT' })], '');
    expect(isDbUnavailableError(aggregate)).toBe(true);
    expect(isDbUnavailableError(new DrizzleQueryError('SELECT 1', [], aggregate))).toBe(true);
    expect(isDbUnavailableError(new AggregateError([new Error('x')], ''))).toBe(false);
  });

  it('풀 문구 오류도 cause 체인 안에서 찾는다', () => {
    expect(isDbUnavailableError(new DrizzleQueryError('SELECT 1', [], new Error('Queue limit reached.')))).toBe(true);
  });

  it.each([
    ['1062 중복', { errno: 1062, code: 'ER_DUP_ENTRY' }],
    ['1317 쿼리 중단(KILL — sqlState 70100 같음)', { errno: 1317, sqlState: '70100' }],
  ])('%s → 아님(500)', (_label, props) => {
    expect(isDbUnavailableError(driver(props))).toBe(false);
  });

  it('DB와 무관한 오류 → 아님', () => {
    expect(isDbUnavailableError(new Error('x'))).toBe(false);
    expect(isDbUnavailableError('string')).toBe(false);
    expect(isDbUnavailableError(null)).toBe(false);
  });
});
