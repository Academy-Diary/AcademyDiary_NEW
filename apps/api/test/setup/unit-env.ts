/**
 * 단위 테스트(`pnpm test`) setupFiles — 실수로 실제 DB에 접속하지 않도록 접속 URL을 닫힌 포트로 고정한다 (QA Q-12).
 * - `DATABASE_URL`(앱·DbModule)과 `TEST_DATABASE_URL`(e2e 헬퍼)을 모두 덮는다. `loadLocalEnv()`는 이미 있는 값을
 *   덮어쓰지 않으므로 .env의 `MARIADB_*`가 읽혀도 이 값이 우선한다.
 * - 127.0.0.1:1은 열려 있지 않은 포트라 접속 시도는 즉시 `ECONNREFUSED`로 실패한다(데이터를 바꿀 수 없다).
 * - DB가 필요한 테스트는 `*.e2e-spec.ts`로 쓴다(`pnpm --filter @academy/api test:e2e`).
 */
export const UNIT_TEST_BLOCKED_DATABASE_URL = 'mysql://unit_test_blocked@127.0.0.1:1/unit_blocked_test';

process.env.DATABASE_URL = UNIT_TEST_BLOCKED_DATABASE_URL;
process.env.TEST_DATABASE_URL = UNIT_TEST_BLOCKED_DATABASE_URL;
delete process.env.ALLOW_REMOTE_TEST_DB;
