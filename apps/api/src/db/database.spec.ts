import { Logger } from '@nestjs/common';

import { applySessionTimeZone, createDatabase, createPool, type SessionConnection } from './database.js';

describe('createDatabase', () => {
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

describe('applySessionTimeZone', () => {
  type QueryCallback = (err: (Error & { errno?: number; code?: string }) | null) => void;

  function fakeConnection(err: (Error & { errno?: number; code?: string }) | null) {
    const query = vi.fn((_sql: string, _values: unknown[], cb: QueryCallback) => cb(err));
    const destroy = vi.fn();
    return { connection: { query, destroy } as unknown as SessionConnection, query, destroy };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('SET time_zone을 파라미터로 실행하고, 성공하면 연결을 유지한다', () => {
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { connection, query, destroy } = fakeConnection(null);
    applySessionTimeZone(connection, '+00:00');
    expect(query).toHaveBeenCalledWith('SET time_zone = ?', ['+00:00'], expect.any(Function));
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
    applySessionTimeZone(connection, 'secret-value');
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledTimes(1);
    const message = String(errorLog.mock.calls[0]![0]);
    expect(message).toContain('errno=1298');
    expect(message).toContain('code=ER_UNKNOWN_TIME_ZONE');
    expect(message).not.toContain('secret-value');
  });
});
