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

/**
 * 교착 재현용 임시 테이블(test/db.e2e-spec.ts) 이름 접두사. 실제 이름은 `<접두사><pid>_<시각ms>`.
 * 강제 종료로 남은 테이블은 globalSetup이 이 접두사로 찾아 지운다 → spec과 setup이 반드시 이 상수를 같이 쓴다.
 */
export const DEADLOCK_PROBE_TABLE_PREFIX = 'e2e_deadlock_probe_';

/** 교착 probe 테이블 이름 형식 (정리 대상 판정용, 이 형식이 아니면 지우지 않는다). 접두사에 정규식 특수문자 없음 */
const DEADLOCK_PROBE_TABLE_NAME = new RegExp(`^${DEADLOCK_PROBE_TABLE_PREFIX}\\d+_\\d+$`);

/** spec이 만드는 probe 테이블 이름 */
export function deadlockProbeTableName(pid: number = process.pid, now: number = Date.now()): string {
  return `${DEADLOCK_PROBE_TABLE_PREFIX}${pid}_${now}`;
}

/** LIKE 이스케이프 문자. sql_mode(NO_BACKSLASH_ESCAPES)에 영향받지 않도록 `\` 대신 `!`를 `ESCAPE '!'`로 명시해 쓴다 */
export const LIKE_ESCAPE_CHAR = '!';

/**
 * information_schema 조회용 LIKE 패턴 (`... LIKE ? ESCAPE '!'`와 함께 쓴다).
 * `_`·`%`는 LIKE 와일드카드이므로 접두사 안의 것은 `!`로 이스케이프한다 (`_`가 임의의 한 글자와 맞지 않도록).
 */
export function deadlockProbeLikePattern(): string {
  return `${DEADLOCK_PROBE_TABLE_PREFIX.replace(/[!%_]/g, (c) => `${LIKE_ESCAPE_CHAR}${c}`)}%`;
}

/** 정리해도 되는 probe 테이블 이름인지 (LIKE 결과를 한 번 더 걸러 다른 테이블을 지우지 않도록) */
export function isDeadlockProbeTable(name: string): boolean {
  return DEADLOCK_PROBE_TABLE_NAME.test(name);
}
