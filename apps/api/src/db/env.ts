/**
 * 환경변수 규칙 (앱·drizzle-kit·테스트 공용, 한 곳에서 관리).
 *
 * - `drizzle.config.ts`(DBA 소유)에서도 import한다 → Node 내장 모듈 외 의존성을 두지 않는다.
 *   (drizzle-kit은 tsx의 CJS 로더로 설정 파일을 읽는다. 무거운 import·Nest 의존 금지)
 * - 함수 이름·경로(`loadLocalEnv`, `resolveDatabaseUrl`)는 DBA와 합의한 계약이다. 바꾸지 않는다.
 *   `MissingDatabaseConfigError`·`isMissingDatabaseConfigError`·`DB_CONFIG_MISSING`도 drizzle.config.ts가 쓰는 계약이다
 *   (docs/dba/changes/2026-12-01-phase1-initial-schema.md 10.2 M1).
 * - 빈 문자열(`KEY=`)은 미설정으로 취급한다.
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Env = Record<string, string | undefined>;

/**
 * 이 파일이 있는 폴더. 기본은 `import.meta.dirname`.
 * drizzle-kit 0.31은 설정 파일을 tsx의 CJS 로더로 읽는데, 이때 `import.meta.dirname`은 undefined이고
 * `import.meta.url`만 채워진다(2026-12-01 실측) → url에서 계산해 대체한다.
 */
const HERE = (import.meta.dirname as string | undefined) ?? dirname(fileURLToPath(import.meta.url));

/** apps/api 경로. src/db(개발·테스트)와 dist/db(빌드) 모두 두 단계 위가 apps/api다 */
const API_ROOT = resolve(HERE, '../..');

/** 로컬 개발용 .env 파일 (앞의 것이 우선: 이미 설정된 값은 덮어쓰지 않으므로 먼저 읽은 값이 남는다) */
export const LOCAL_ENV_FILES: readonly string[] = [resolve(API_ROOT, '.env'), resolve(API_ROOT, '../../.env')];

/**
 * 로컬 개발: `apps/api/.env` → 루트 `.env` 순서로 있으면 읽는다.
 * - 이미 설정된 환경변수는 덮어쓰지 않는다(`process.loadEnvFile` 동작).
 * - 실행 위치(cwd)와 무관하게 이 파일 위치 기준으로 찾는다.
 * - `NODE_ENV=production`이면 아무것도 하지 않는다(운영 환경변수는 외부에서 주입).
 */
export function loadLocalEnv(): void {
  if (process.env.NODE_ENV === 'production') {
    return;
  }
  for (const file of LOCAL_ENV_FILES) {
    if (existsSync(file)) {
      process.loadEnvFile(file);
    }
  }
}

/** 빈 문자열·공백만 있는 값은 미설정(undefined)으로 본다 */
function read(env: Env, key: string): string | undefined {
  const value = env[key]?.trim();
  return value ? value : undefined;
}

/** `MissingDatabaseConfigError.code` 값. drizzle.config.ts는 이 값으로 판별한다 */
export const DB_CONFIG_MISSING = 'DB_CONFIG_MISSING';

/**
 * DB 접속 정보가 아예 없음(`DATABASE_URL`·`MARIADB_USER` 모두 미설정).
 * - drizzle-kit `generate`·`check`처럼 접속이 필요 없는 명령은 이 오류만 무시하고 진행할 수 있다.
 * - 그 밖의 설정 오류(`DB_NAME` 형식 등)는 일반 `Error`로 던진다 → 무시하지 말고 그대로 드러낸다.
 */
export class MissingDatabaseConfigError extends Error {
  override readonly name = 'MissingDatabaseConfigError';
  readonly code = DB_CONFIG_MISSING;

  constructor() {
    super('DB 접속 정보가 없습니다. DATABASE_URL 또는 MARIADB_USER(루트 .env)를 설정하세요. apps/api/.env.example 참고');
  }
}

/**
 * 접속 정보 없음 오류인지 판별한다.
 * `instanceof`에 더해 `code`로도 판별한다: drizzle-kit의 tsx CJS 로더 등으로 이 모듈이 두 번 로드되면
 * 클래스가 달라 `instanceof`가 false가 될 수 있다.
 */
export function isMissingDatabaseConfigError(error: unknown): error is MissingDatabaseConfigError {
  return (
    error instanceof MissingDatabaseConfigError ||
    (error instanceof Error && (error as { code?: unknown }).code === DB_CONFIG_MISSING)
  );
}

/** `DB_NAME`에 허용하는 문자 (URL path에 인코딩 없이 붙인다) */
const DB_NAME_PATTERN = /^[A-Za-z0-9_]+$/;

/** `MARIADB_PORT`: 1~65535 십진 정수 (앞자리 0 불가) */
const PORT_PATTERN = /^[1-9][0-9]{0,4}$/;
const MAX_PORT = 65_535;

/** 접속 URL 형식 오류 문구. 값(URL·사용자·비밀번호·호스트)은 넣지 않는다 */
const INVALID_URL_MESSAGE =
  'DB 접속 URL 형식이 올바르지 않습니다. DATABASE_URL(mysql://사용자:비밀번호@호스트:포트/DB, 비밀번호의 특수문자는 URL 인코딩, ' +
  '쿼리 문자열·# 불가) 또는 MARIADB_HOST·MARIADB_PORT를 확인하세요';

/**
 * 접속 URL 형식을 검사한다. 통과하지 못하면 **값을 담지 않은** 일반 `Error`를 던진다.
 * - Node `new URL()`의 `ERR_INVALID_URL`은 `input` 속성에 URL 원문(비밀번호 포함)을 담는다 → 그 오류를 그대로 내보내거나
 *   `cause`로 연결하지 않는다(로거·Nest 기동 실패 출력이 오류 객체 속성을 출력한다, QA B2-1).
 * - `mysql:` 스킴, 호스트 필수, 포트(있으면) 1~65535.
 * - 쿼리 문자열(`?`)·프래그먼트(`#`) 거부: mysql2는 URL 쿼리를 드라이버 옵션(`multipleStatements` 등)으로 해석해
 *   코드의 풀 옵션을 바꿀 수 있다. `#`은 인코딩하지 않은 비밀번호 특수문자가 잘려 해석되는 경우다.
 * - DB 이름(path)은 검사하지 않는다(`DATABASE_URL`은 운영자가 직접 정한 값).
 */
export function assertDatabaseUrlFormat(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(INVALID_URL_MESSAGE);
  }
  const portOk = parsed.port === '' || (PORT_PATTERN.test(parsed.port) && Number(parsed.port) <= MAX_PORT);
  if (parsed.protocol !== 'mysql:' || !parsed.hostname || !portOk || parsed.search !== '' || parsed.hash !== '') {
    throw new Error(INVALID_URL_MESSAGE);
  }
  // "...?" / "...#"처럼 빈 쿼리·프래그먼트는 URL 객체에서 빈 문자열이 되므로 원문으로 한 번 더 확인
  if (url.includes('?') || url.includes('#')) {
    throw new Error(INVALID_URL_MESSAGE);
  }
}

/**
 * DB 접속 URL.
 * - `DATABASE_URL`이 있으면 형식만 검사하고 그대로 쓴다.
 * - 없으면 `MARIADB_USER`(필수)·`MARIADB_PASSWORD`·`MARIADB_HOST`(기본 127.0.0.1)·`MARIADB_PORT`(기본 3306)·
 *   `DB_NAME`(기본 academy_dev)으로 만든다. 사용자·비밀번호는 URL 인코딩한다.
 * - 둘 다 없으면 `MissingDatabaseConfigError`(code `DB_CONFIG_MISSING`).
 * - 그 밖의 설정 오류는 값을 담지 않은 일반 `Error`: `DB_NAME`(영문자·숫자·밑줄만, `DATABASE_URL`을 쓸 때는 검사 안 함),
 *   `MARIADB_PORT`(1~65535 정수), URL 형식(`assertDatabaseUrlFormat`).
 */
export function resolveDatabaseUrl(env: Env = process.env): string {
  const databaseUrl = read(env, 'DATABASE_URL');
  if (databaseUrl) {
    assertDatabaseUrlFormat(databaseUrl);
    return databaseUrl;
  }
  const user = read(env, 'MARIADB_USER');
  if (!user) {
    throw new MissingDatabaseConfigError();
  }
  const password = encodeURIComponent(env.MARIADB_PASSWORD ?? '');
  const rawHost = read(env, 'MARIADB_HOST') ?? '127.0.0.1';
  // IPv6 주소(::1 등)는 URL에서 대괄호로 감싼다
  const host = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;
  const port = read(env, 'MARIADB_PORT') ?? '3306';
  if (!PORT_PATTERN.test(port) || Number(port) > MAX_PORT) {
    throw new Error('MARIADB_PORT는 1~65535 사이의 정수여야 합니다. 루트 .env의 MARIADB_PORT를 확인하세요');
  }
  const dbName = read(env, 'DB_NAME') ?? 'academy_dev';
  // DB 이름은 URL path에 그대로 붙으므로 `#`·`?`·`/`·공백 등이 섞이면 다른 DB·옵션으로 해석될 수 있다 → 허용 문자만
  if (!DB_NAME_PATTERN.test(dbName)) {
    throw new Error('DB_NAME은 영문자·숫자·밑줄(_)만 사용할 수 있습니다. 루트 .env의 DB_NAME을 확인하세요');
  }
  const url = `mysql://${encodeURIComponent(user)}:${password}@${host}:${port}/${dbName}`;
  assertDatabaseUrlFormat(url); // MARIADB_HOST에 공백 등이 섞인 경우
  return url;
}
