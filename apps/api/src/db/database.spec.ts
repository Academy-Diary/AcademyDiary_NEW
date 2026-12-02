import { inspect } from 'node:util';

import { Logger } from '@nestjs/common';
import mysql from 'mysql2/promise';

import {
  applySessionSettings,
  buildPoolOptions,
  connectDatabase,
  createDatabase,
  createPool,
  DatabaseConnectionError,
  POOL_DEFAULTS,
  SESSION_MAX_STATEMENT_TIME_SECONDS,
  SESSION_SETTINGS_SQL,
  type SessionConnection,
  verifyConnection,
} from './database.js';

/** 단위 테스트용 접속 불가 주소 (포트 1: 열려 있지 않음 → 즉시 ECONNREFUSED, DB 불필요) */
const UNREACHABLE_URL = 'mysql://u:secret-pw@127.0.0.1:1/none_test';

describe('createDatabase', () => {
  it.each([-1, 31_536_001, Number.NaN])('maxStatementTimeSeconds 범위 밖(%d) → 풀을 만들지 않고 TypeError', (value) => {
    expect(() => createPool('mysql://u:p@127.0.0.1:1/none_test', { maxStatementTimeSeconds: value })).toThrow(TypeError);
  });

  it('풀을 클라이언트로 쓰는 Drizzle 인스턴스를 만든다 (mode 오인식 버그 회귀 방지)', async () => {
    // 풀은 첫 쿼리 전까지 접속하지 않으므로 DB 없이 확인 가능
    const pool = createPool('mysql://u:p@127.0.0.1:1/none_test');
    try {
      const db = createDatabase(pool);
      expect(db.$client).toBe(pool);
      // 설정 객체가 클라이언트로 오인되면 세션 클라이언트에 query/execute가 없다
      const session = (db as unknown as { session: { client: { execute?: unknown } } }).session;
      expect(typeof session.client.execute).toBe('function');
    } finally {
      await pool.end();
    }
  });
});

describe('buildPoolOptions (QA Q-7·B2-2 풀 설정, 동작 확인은 test/db.e2e-spec.ts)', () => {
  it('기본값: 대기열 상한·접속 타임아웃·유휴 정리·keep-alive·다중 문장 금지를 명시한다', () => {
    expect(buildPoolOptions(UNREACHABLE_URL)).toEqual({
      uri: UNREACHABLE_URL,
      connectionLimit: 10,
      maxIdle: 2,
      idleTimeout: 60_000,
      queueLimit: 100,
      connectTimeout: 10_000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10_000,
      multipleStatements: false,
      timezone: 'Z',
    });
  });

  it('mysql2는 maxIdle < connectionLimit일 때만 유휴 정리 타이머를 켠다 → 기본값이 이 조건을 만족한다', () => {
    expect(POOL_DEFAULTS.maxIdle).toBeLessThan(POOL_DEFAULTS.connectionLimit);
    expect(POOL_DEFAULTS.queueLimit).toBeGreaterThan(0); // 0 = 무제한
  });

  it('옵션으로 바꿀 수 있다', () => {
    expect(
      buildPoolOptions(UNREACHABLE_URL, { connectionLimit: 4, queueLimit: 3, connectTimeout: 500, idleTimeout: 100 }),
    ).toMatchObject({ connectionLimit: 4, maxIdle: 2, queueLimit: 3, connectTimeout: 500, idleTimeout: 100 });
  });

  it.each([
    [1, 0],
    [2, 1],
    [3, 2],
    [10, 2],
  ])('기본 maxIdle은 항상 connectionLimit보다 작다 — 유휴 정리가 꺼지지 않도록 (connectionLimit %i → maxIdle %i)', (limit, idle) => {
    expect(buildPoolOptions(UNREACHABLE_URL, { connectionLimit: limit })).toMatchObject({ maxIdle: idle });
  });

  it.each([
    [{ connectionLimit: 2, maxIdle: 2 }],
    [{ connectionLimit: 2, maxIdle: 3 }],
    [{ maxIdle: -1 }],
    [{ maxIdle: 1.5 }],
  ])('maxIdle이 connectionLimit 이상이거나 0 미만·정수 아님이면 거부 (%o)', (options) => {
    expect(() => buildPoolOptions(UNREACHABLE_URL, options)).toThrow('maxIdle');
  });

  it.each([
    ['connectionLimit', { connectionLimit: 0 }],
    ['queueLimit', { queueLimit: 0 }], // 0이면 mysql2에서 무제한
    ['connectTimeout', { connectTimeout: -1 }],
    ['idleTimeout', { idleTimeout: 1.5 }],
    ['maxIdle', { maxIdle: Number.NaN }],
  ])('수치 옵션은 양의 정수만 (%s)', (name, options) => {
    expect(() => buildPoolOptions(UNREACHABLE_URL, options)).toThrow(name);
  });
});

describe('접속 URL 형식 오류 — 비밀번호·호스트가 오류 객체 어디에도 없다 (QA B2-1)', () => {
  const SECRET = 'SECRETPW123';

  /** Nest ExceptionHandler·로거처럼 오류 객체를 통째로 출력했을 때의 문자열 (속성·cause 포함) */
  const dump = (error: unknown) => inspect(error, { depth: 10, showHidden: true });

  it.each([
    `mysql://academy:${SECRET}@127.0.0.1:notaport/academy_test`, // QA 재현 값
    `mysql://academy:${SECRET}@127.0.0.1:70000/academy_test`,
    `mysql://academy:${SECRET}@127.0.0.1:3307/academy_test?multipleStatements=true`, // 드라이버 옵션 덮어쓰기
    `mysql://academy:${SECRET}@127.0.0.1:3307/academy_test?`,
    `mysql://academy:pa#${SECRET}@127.0.0.1:3307/academy_test`, // 인코딩 안 한 #
    `postgres://academy:${SECRET}@127.0.0.1:3307/academy_test`,
    `not a url ${SECRET}`,
  ])('createPool·connectDatabase가 값 없는 오류로 실패한다: %s', async (url) => {
    const createPoolSpy = vi.spyOn(mysql, 'createPool');
    try {
      for (const error of [
        (() => {
          try {
            createPool(url);
          } catch (e) {
            return e;
          }
          return undefined;
        })(),
        await connectDatabase(url).catch((e: unknown) => e),
      ]) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain('DB 접속 URL 형식이 올바르지 않습니다');
        const text = dump(error);
        expect(text).not.toContain(SECRET);
        expect(text).not.toContain('127.0.0.1');
        expect(text).not.toContain('academy_test');
        expect(text).not.toContain('ERR_INVALID_URL');
      }
      expect(createPoolSpy).not.toHaveBeenCalled(); // 드라이버에 넘기기 전에 거부
    } finally {
      createPoolSpy.mockRestore();
    }
  });
});

describe('verifyConnection·connectDatabase (QA Q-7 기동 시 접속 확인)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('SELECT 1이 성공하면 통과한다', async () => {
    const query = vi.fn().mockResolvedValue([[{ 1: 1 }], []]);
    await expect(verifyConnection({ query } as unknown as mysql.Pool)).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('실패하면 errno·code만 담은 DatabaseConnectionError (서버 메시지·사용자·비밀번호 없음, cause 없음)', async () => {
    const raw = Object.assign(new Error("Access denied for user 'secret-user'@'172.0.0.1' (using password: YES)"), {
      errno: 1045,
      code: 'ER_ACCESS_DENIED_ERROR',
      sqlMessage: "Access denied for user 'secret-user'",
    });
    const query = vi.fn().mockRejectedValue(raw);
    const error = await verifyConnection({ query } as unknown as mysql.Pool).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatabaseConnectionError);
    expect(error).toMatchObject({ name: 'DatabaseConnectionError', errno: 1045, code: 'ER_ACCESS_DENIED_ERROR' });
    const { message, stack, cause } = error as Error;
    expect(message).toContain('errno=1045');
    expect(message).toContain('code=ER_ACCESS_DENIED_ERROR');
    expect(`${message}\n${stack}`).not.toContain('secret-user');
    expect(cause).toBeUndefined();
  });

  it('errno·code가 없는 오류(대기열 초과 등)는 unknown으로 표시한다', async () => {
    const query = vi.fn().mockRejectedValue(new Error('Queue limit reached.'));
    const error = (await verifyConnection({ query } as unknown as mysql.Pool).catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(DatabaseConnectionError);
    expect(error.message).toContain('errno=unknown, code=unknown');
  });

  it('connectDatabase: 접속할 수 없으면 DatabaseConnectionError를 던지고 만든 풀을 닫는다 (URL·비밀번호 노출 없음)', async () => {
    const createPoolSpy = vi.spyOn(mysql, 'createPool');
    const error = await connectDatabase(UNREACHABLE_URL, { connectTimeout: 2_000 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatabaseConnectionError);
    expect(error).toMatchObject({ code: 'ECONNREFUSED' });
    expect(String((error as Error).message)).not.toContain('secret-pw');
    expect(String((error as Error).message)).not.toContain('127.0.0.1');
    expect(inspect(error, { depth: 10, showHidden: true })).not.toContain('secret-pw');
    // 풀이 닫혔는지: 닫힌 풀에 다시 요청하면 'Pool is closed.'
    expect(createPoolSpy).toHaveBeenCalledTimes(1);
    const pool = createPoolSpy.mock.results[0]!.value as mysql.Pool;
    await expect(pool.query('SELECT 1')).rejects.toThrow('Pool is closed');
  });
});

describe('applySessionSettings (Q-9)', () => {
  type QueryCallback = (err: (Error & { errno?: number; code?: string }) | null) => void;

  function fakeConnection(err: (Error & { errno?: number; code?: string }) | null) {
    const query = vi.fn((_sql: string, _values: unknown[], cb: QueryCallback) => cb(err));
    const destroy = vi.fn();
    return { connection: { query, destroy } as unknown as SessionConnection, query, destroy };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const settings = (timeZone: string) => ({ timeZone, maxStatementTimeSeconds: SESSION_MAX_STATEMENT_TIME_SECONDS });

  it('SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci + time_zone·max_statement_time(파라미터)을 한 문장으로 실행하고, 성공하면 연결을 유지한다', () => {
    expect(SESSION_SETTINGS_SQL).toBe(
      'SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = ?, max_statement_time = ?',
    );
    // QA B2-3 사용자 결정: 10초
    expect(SESSION_MAX_STATEMENT_TIME_SECONDS).toBe(10);
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { connection, query, destroy } = fakeConnection(null);
    applySessionSettings(connection, settings('+00:00'));
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(SESSION_SETTINGS_SQL, ['+00:00', 10], expect.any(Function));
    expect(destroy).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('실패하면 연결을 폐기하고 errno·code만 로그로 남긴다 (값·메시지는 넣지 않음)', () => {
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const err = Object.assign(new Error("Unknown or incorrect time zone: 'secret-value'"), {
      errno: 1298,
      code: 'ER_UNKNOWN_TIME_ZONE',
    });
    const { connection, destroy } = fakeConnection(err);
    applySessionSettings(connection, settings('secret-value'));
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledTimes(1);
    const message = String(errorLog.mock.calls[0]![0]);
    expect(message).toContain('errno=1298');
    expect(message).toContain('code=ER_UNKNOWN_TIME_ZONE');
    expect(message).not.toContain('secret-value');
  });

  it('실패하면 원인(errno·code만)을 onError로 알린다 — 기동 확인 오류에 실제 원인을 싣기 위해 (agy 2)', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const err = Object.assign(new Error("Unknown or incorrect time zone: 'secret-value'"), {
      errno: 1298,
      code: 'ER_UNKNOWN_TIME_ZONE',
    });
    const { connection } = fakeConnection(err);
    const onError = vi.fn();
    applySessionSettings(connection, settings('secret-value'), onError);
    expect(onError).toHaveBeenCalledExactlyOnceWith({ errno: 1298, code: 'ER_UNKNOWN_TIME_ZONE' });
    const ok = fakeConnection(null);
    applySessionSettings(ok.connection, settings('+00:00'), onError);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
