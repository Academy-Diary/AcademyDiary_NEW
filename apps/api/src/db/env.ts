/**
 * 환경변수 규칙 (앱·drizzle-kit·테스트 공용, 한 곳에서 관리).
 *
 * - `drizzle.config.ts`(DBA 소유)에서도 import한다 → Node 내장 모듈 외 의존성을 두지 않는다.
 *   (drizzle-kit은 tsx의 CJS 로더로 설정 파일을 읽는다. 무거운 import·Nest 의존 금지)
 * - 함수 이름·경로(`loadLocalEnv`, `resolveDatabaseUrl`)는 DBA와 합의한 계약이다. 바꾸지 않는다.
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

/** `DB_NAME`에 허용하는 문자 (URL path에 인코딩 없이 붙인다) */
const DB_NAME_PATTERN = /^[A-Za-z0-9_]+$/;

/**
 * DB 접속 URL.
 * - `DATABASE_URL`이 있으면 그대로 쓴다.
 * - 없으면 `MARIADB_USER`(필수)·`MARIADB_PASSWORD`·`MARIADB_HOST`(기본 127.0.0.1)·`MARIADB_PORT`(기본 3306)·
 *   `DB_NAME`(기본 academy_dev)으로 만든다. 사용자·비밀번호는 URL 인코딩한다.
 * - `DB_NAME`은 영문자·숫자·밑줄만 허용한다(아니면 예외). `DATABASE_URL`을 쓸 때는 검사하지 않는다.
 */
export function resolveDatabaseUrl(env: Env = process.env): string {
  const databaseUrl = read(env, 'DATABASE_URL');
  if (databaseUrl) {
    return databaseUrl;
  }
  const user = read(env, 'MARIADB_USER');
  if (!user) {
    throw new Error(
      'DB 접속 정보가 없습니다. DATABASE_URL 또는 MARIADB_USER(루트 .env)를 설정하세요. apps/api/.env.example 참고',
    );
  }
  const password = encodeURIComponent(env.MARIADB_PASSWORD ?? '');
  const rawHost = read(env, 'MARIADB_HOST') ?? '127.0.0.1';
  // IPv6 주소(::1 등)는 URL에서 대괄호로 감싼다
  const host = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;
  const port = read(env, 'MARIADB_PORT') ?? '3306';
  const dbName = read(env, 'DB_NAME') ?? 'academy_dev';
  // DB 이름은 URL path에 그대로 붙으므로 `#`·`?`·`/`·공백 등이 섞이면 다른 DB·옵션으로 해석될 수 있다 → 허용 문자만
  if (!DB_NAME_PATTERN.test(dbName)) {
    throw new Error('DB_NAME은 영문자·숫자·밑줄(_)만 사용할 수 있습니다. 루트 .env의 DB_NAME을 확인하세요');
  }
  return `mysql://${encodeURIComponent(user)}:${password}@${host}:${port}/${dbName}`;
}
