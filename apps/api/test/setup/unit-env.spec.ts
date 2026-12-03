import { connectDatabase, DatabaseConnectionError } from '../../src/db/database.js';
import { resolveDatabaseUrl } from '../../src/db/env.js';
import { resolveTestDatabaseUrl } from './test-database-url.js';
import { UNIT_TEST_BLOCKED_DATABASE_URL } from './unit-env.js';

describe('단위 테스트 DB 차단 (Q-12)', () => {
  it('앱과 e2e 헬퍼가 고르는 접속 URL이 모두 닫힌 포트다 (.env를 읽어도 덮어쓰지 않음)', () => {
    expect(resolveDatabaseUrl()).toBe(UNIT_TEST_BLOCKED_DATABASE_URL);
    expect(resolveTestDatabaseUrl()).toBe(UNIT_TEST_BLOCKED_DATABASE_URL);
    expect(new URL(UNIT_TEST_BLOCKED_DATABASE_URL).port).toBe('1');
  });

  it('실수로 접속해도 즉시 실패한다 (DatabaseConnectionError, ECONNREFUSED)', async () => {
    const error: unknown = await connectDatabase(resolveDatabaseUrl()).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(DatabaseConnectionError);
    expect(error).toMatchObject({ code: 'ECONNREFUSED' });
  });
});
