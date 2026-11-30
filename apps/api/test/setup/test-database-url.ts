/**
 * 테스트 DB 접속 URL 결정 + 안전장치.
 * 우선순위: `TEST_DATABASE_URL` → (apps/api/.env → 루트 .env를 읽은 뒤) `MARIADB_*` + DB 이름 academy_test.
 * 환경변수 해석은 앱과 같은 `src/db/env.ts`를 쓴다 (빈 문자열 = 미설정).
 *
 * 안전장치 (개발·원격 DB에 테스트 데이터를 만들거나 마이그레이션하지 않도록)
 * - DB 이름이 `_test`로 끝나야 한다. 정확히 `_test`(접두어 없음)는 거부.
 * - 호스트는 로컬(127.0.0.1 / localhost / ::1)만. 원격은 `ALLOW_REMOTE_TEST_DB=true`를 명시할 때만 허용.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { type Env, loadLocalEnv, resolveDatabaseUrl } from '../../src/db/env.js';

const API_ROOT = resolve(import.meta.dirname, '../..');

const LOCAL_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/** 테스트 DB URL이 안전한지 검사한다. 안전하지 않으면 예외 */
export function assertSafeTestDatabaseUrl(url: string, env: Env = process.env): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // URL 원문에는 비밀번호가 있으므로 메시지에 넣지 않는다
    throw new Error('테스트 DB URL 형식이 올바르지 않습니다');
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!dbName.endsWith('_test') || dbName === '_test') {
    throw new Error(`테스트 DB 이름은 <이름>_test 형식이어야 합니다 (현재: ${dbName || '(없음)'})`);
  }
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase()) && env.ALLOW_REMOTE_TEST_DB !== 'true') {
    throw new Error(
      `테스트 DB는 로컬 호스트만 허용합니다 (현재: ${parsed.hostname}). 원격을 쓰려면 ALLOW_REMOTE_TEST_DB=true를 명시하세요`,
    );
  }
}

export function resolveTestDatabaseUrl(): string {
  loadLocalEnv(); // 이미 있는 환경변수는 덮어쓰지 않는다
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  const url = explicit || resolveDatabaseUrl({ ...process.env, DATABASE_URL: undefined, DB_NAME: 'academy_test' });
  assertSafeTestDatabaseUrl(url);
  return url;
}

export const MIGRATIONS_FOLDER = resolve(API_ROOT, 'drizzle');
/** drizzle.config.ts의 migrations.table과 같아야 한다 */
export const MIGRATIONS_TABLE = '__drizzle_migrations';

/** 마이그레이션 폴더에 적용할 것이 있는지 (폴더·journal이 없거나 항목이 0개면 false) */
export function countJournalEntries(folder: string = MIGRATIONS_FOLDER): number {
  const journal = resolve(folder, 'meta/_journal.json');
  if (!existsSync(journal)) {
    return 0;
  }
  return (JSON.parse(readFileSync(journal, 'utf8')) as { entries?: unknown[] }).entries?.length ?? 0;
}
