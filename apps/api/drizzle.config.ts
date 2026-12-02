/**
 * drizzle-kit 설정 (DBA 소유).
 * - 사용하는 명령: `drizzle-kit generate`(DBA만, 최신 main 위에서) → DBA 검토 → `drizzle-kit migrate`, `drizzle-kit check`
 * - `push`/`pull` 금지 (MariaDB CHECK 읽기 실패 #5550, 마이그레이션 이력 우회)
 * - 실행 위치: apps/api (`corepack pnpm --filter @academy/api exec drizzle-kit ...`)
 * - generate 전에 `@academy/shared`를 빌드한다 (스키마가 shared의 ENUM 상수를 쓰므로)
 *
 * 접속 정보: 앱·테스트와 같은 규칙(`src/db/env.ts`)을 쓴다 — 단일 기준.
 * `apps/api/.env` → 루트 `.env` 순서로 읽고(이미 설정된 값 유지), `DATABASE_URL` 우선, 없으면
 * `MARIADB_USER`/`MARIADB_PASSWORD`/`MARIADB_HOST`/`MARIADB_PORT`/`DB_NAME`(기본 academy_dev)으로 만든다.
 * 테스트 DB에 적용하려면 `DB_NAME=academy_test`(DATABASE_URL이 없을 때) 또는 `DATABASE_URL`을 지정한다.
 *
 * 주의
 * - drizzle-kit 0.31은 이 파일을 tsx의 CJS 로더로 읽는다 → 여기서 `import.meta.dirname`을 직접 쓰지 않는다(undefined).
 * - `out`은 상대 경로만 (절대 경로면 두 번째 generate부터 실패하는 drizzle-kit 버그, PoC 실측).
 * - generate·check는 DB에 접속하지 않는다. 접속 정보가 아예 없을 때(`MissingDatabaseConfigError`)만 URL을 비워 두고,
 *   migrate 때 drizzle-kit이 오류를 낸다. 그 밖의 설정 오류(`DB_NAME` 형식 등)는 삼키지 않고 그대로 던진다(QA M1).
 *   → `DB_NAME`이 잘못되면 generate·check도 실패한다(설정 오류를 일찍 드러내는 쪽을 택함).
 * - 연결 콜레이션: drizzle-kit migrate 연결은 `SET NAMES`를 하지 않아 세션 콜레이션이 `utf8mb4_unicode_ci`다.
 *   DDL은 영향 없음 — 테이블·컬럼 콜레이션은 DB 기본값(uca1400)·명시값을 따르고, CHECK·생성 컬럼·DML의 `컬럼 = '리터럴'`은
 *   컬럼 콜레이션이 우선한다. 예외: 리터럴끼리 비교하는 식, VIEW·TRIGGER·프로시저(생성 시 연결 콜레이션을 저장) →
 *   마이그레이션에 넣게 되면 `COLLATE`를 명시한다 (docs/dba/memory.md 2026-12-02 판단).
 */
import { defineConfig } from 'drizzle-kit';

import { isMissingDatabaseConfigError, loadLocalEnv, resolveDatabaseUrl } from './src/db/env.js';

loadLocalEnv();

/**
 * generate·check는 접속 정보가 필요 없으므로, 접속 정보가 아예 없을 때만 예외 대신 빈 값으로 둔다.
 * 다른 설정 오류(`DB_NAME` 형식 등)는 다시 던져 원래 문구가 보이게 한다.
 */
function databaseUrlOrEmpty(): string {
  try {
    return resolveDatabaseUrl();
  } catch (error) {
    if (isMissingDatabaseConfigError(error)) {
      return '';
    }
    throw error;
  }
}

export default defineConfig({
  dialect: 'mysql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: { url: databaseUrlOrEmpty() },
  migrations: { table: '__drizzle_migrations' },
  breakpoints: true,
  strict: true,
  verbose: true,
});
