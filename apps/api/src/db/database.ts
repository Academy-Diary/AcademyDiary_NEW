/**
 * DB 연결 (mysql2 풀 + Drizzle 인스턴스).
 *
 * 규칙 (docs/dba/changes/2026-11-30-orm-review.md 조건 C1~C7, docs/dba/changes/2026-11-30-poc-drizzle.md §8)
 * - 접속 정보(URL)는 `env.ts`의 `resolveDatabaseUrl()`로 만든다 (환경변수 규칙은 env.ts 한 곳).
 * - 세션 설정: 새 연결마다 `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = '+00:00', max_statement_time = 10`
 *   (서버 설정에 의존하지 않음. DATETIME = UTC, 연결 콜레이션 = DB 기본 콜레이션 — DBA 제안서 10.1 Q-9,
 *   문장 실행 시간 상한 10초 — QA B2-3, 사용자 결정 2026-12-02).
 *   실패하면 연결을 버리고 errno·code만 로그로 남긴다(쿼리 파라미터·접속 정보는 로그에 넣지 않는다).
 * - 풀: 대기열 상한·접속 타임아웃·유휴 연결 정리·keep-alive·다중 문장 금지를 명시한다(QA Q-7, B2-2).
 *   URL 쿼리 문자열은 거부한다(드라이버 옵션을 바꿀 수 없게, `assertDatabaseUrlFormat`).
 *   앱 기동 시 `connectDatabase()`가 `SELECT 1`로 접속을 확인하고, 실패하면 기동을 중단한다(fail fast).
 *   기동 실패 오류에는 URL·사용자·비밀번호·서버 메시지 원문을 담지 않는다(QA B2-1).
 * - `db.query`(관계형 쿼리) 금지 → drizzle()에 schema를 넘기지 않는다. `db.query.xxx`는 타입 오류가 된다.
 */
import { Logger } from '@nestjs/common';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import type { PoolConnection as CorePoolConnection } from 'mysql2';
import mysql from 'mysql2/promise';

import { assertDatabaseUrlFormat } from './env.js';

/** `$client`(mysql2 promise 풀)는 DrizzleModule이 종료 시 닫는다 */
export type Database = MySql2Database & { $client: mysql.Pool };
/** `db.transaction()` 콜백이 받는 트랜잭션 객체 */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** 일반 연결과 트랜잭션을 모두 받는 함수용 */
export type DbOrTx = Database | Transaction;

/** 앱 세션 시간대. DATETIME 컬럼은 UTC로 저장한다 (C3) */
export const SESSION_TIME_ZONE = '+00:00';

/**
 * 연결 문자 집합·콜레이션. DB 기본 콜레이션(`utf8mb4_uca1400_ai_ci`)과 맞춘다.
 * 이 콜레이션의 ID는 2304라 MySQL 프로토콜 핸드셰이크(1바이트)와 mysql2 `charset` 옵션으로는 지정할 수 없다
 * → 연결 직후 `SET NAMES ... COLLATE ...`로 바꾼다 (DBA 제안서 10.1, 2026-12-02 실측).
 */
export const SESSION_CHARSET = 'utf8mb4';
export const SESSION_COLLATION = 'utf8mb4_uca1400_ai_ci';

/**
 * 새 연결마다 실행하는 세션 설정 SQL. 문자 집합·콜레이션은 고정 상수(식별자라 파라미터로 넘길 수 없음),
 * 시간대만 파라미터로 넘긴다. 한 문장으로 보내 왕복을 늘리지 않는다.
 */
export const SESSION_SETTINGS_SQL = `SET NAMES ${SESSION_CHARSET} COLLATE ${SESSION_COLLATION}, time_zone = ?, max_statement_time = ?`;

/**
 * 문장 하나의 실행 시간 상한(초) — QA B2-3, 사용자 결정 10초(2026-12-02). 이 풀(앱 연결)에만 적용된다.
 *
 * MariaDB `max_statement_time` 적용 범위 (MariaDB 11.8.10 실측 2026-12-02 + 공식 문서 "Server System Variables"·"Aborting Statements"):
 * - **SELECT만이 아니라 모든 문장**: SELECT·INSERT(…SELECT)·UPDATE·DELETE·DDL(ALTER의 메타데이터 잠금 대기 포함)이 모두 1초 설정에서
 *   errno 1969(ER_STATEMENT_TIMEOUT, SQLSTATE 70100)로 중단됐다. **행 잠금 대기도 포함** → `innodb_lock_wait_timeout`(기본 50초)보다
 *   먼저 1969가 난다(1205 대신). 저장 프로시저 안의 문장은 제외(문서). (SELECT만 제한하는 것은 MySQL의 `max_execution_time`)
 * - 트랜잭션: **그 문장만** 중단되고 트랜잭션은 열린 채 남는다(이전 문장 결과 유지, `@@in_transaction` = 1).
 *   `runInTransaction`은 오류를 다시 던지므로 Drizzle이 ROLLBACK한다. 1969는 재시도 대상이 아니다.
 * - 세션 변수라 이 풀의 연결에만 적용 → drizzle-kit migrate·e2e globalSetup(별도 연결, SET 없음)·DBA 수동 작업은 영향 없음.
 *   개별 문장에서 늘려야 하면 `SET STATEMENT max_statement_time = N FOR <문장>`(실측: 0으로 무제한 동작 확인).
 * - 응답: 예외 필터가 1969를 503 `SERVICE_UNAVAILABLE`로 바꾼다(common/errors/db-error.ts).
 */
export const SESSION_MAX_STATEMENT_TIME_SECONDS = 10;

/** 새 연결마다 적용하는 세션 값 */
export interface SessionSettings {
  timeZone: string;
  /** 초 단위, 0 = 제한 없음 (MariaDB 범위 0~31536000) */
  maxStatementTimeSeconds: number;
}

/**
 * 풀 기본값 (QA Q-7·B2-2). 구성원 100명 이하 학원, API 프로세스 1개 기준.
 * - `connectionLimit` 10: 동시에 쓰는 최대 연결 수. 넘는 요청은 대기열에서 기다린다(MariaDB 기본 max_connections 151 대비 여유).
 * - `queueLimit` 100: 대기열 상한. 넘으면 즉시 `Queue limit reached.` 오류(무제한 대기로 요청이 쌓이지 않도록).
 *   mysql2 풀에는 "대기열에서 기다리는 시간" 제한이 없다 → 상한으로만 막는다.
 * - `connectTimeout` 10초: 새 물리 연결의 접속(핸드셰이크 포함) 제한 시간. 기동 시 접속 확인에도 적용된다.
 * - `maxIdle` 2 · `idleTimeout` 60초: mysql2는 **`maxIdle < connectionLimit`일 때만** 유휴 정리 타이머를 켠다
 *   (mysql2 3.24.6 lib/base/pool.js 생성자 — 그래서 `buildPoolOptions`가 이 조건을 강제한다). 타이머는 **1초마다** 돌며
 *   maxIdle을 넘는 유휴 연결은 바로, 나머지는 idleTimeout(60초)보다 오래 쉬면 닫는다
 *   → 몰린 요청 뒤 늘어난 연결이 계속 남지 않고, 서버 `wait_timeout`(기본 8시간)보다 훨씬 먼저 정리된다.
 *   평소 동시 쿼리가 적은 소규모 학원 기준으로 2개를 유휴 상한으로 둔다(필요하면 다시 연결 — 연결마다 세션 설정 1회).
 *   서버가 먼저 끊은 연결은 mysql2가 감지해 풀에서 뺀다.
 * - `enableKeepAlive`·`keepAliveInitialDelay` 10초: TCP keep-alive로 중간 장비가 조용히 끊은 연결을 감지한다.
 * - `multipleStatements` false: 한 번에 여러 SQL 문 실행 금지(SQL 주입 피해 확대 방지). mysql2 기본값도 false지만 명시한다.
 */
export const POOL_DEFAULTS = {
  connectionLimit: 10,
  queueLimit: 100,
  connectTimeout: 10_000,
  maxIdle: 2,
  idleTimeout: 60_000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10_000,
  multipleStatements: false,
} as const;

export interface CreatePoolOptions {
  connectionLimit?: number;
  queueLimit?: number;
  connectTimeout?: number;
  maxIdle?: number;
  idleTimeout?: number;
  /** 테스트에서 연결 훅 동작을 확인할 때만 바꾼다 */
  timeZone?: string;
  /** 테스트에서 시간 초과 동작을 확인할 때만 바꾼다 (기본 10초) */
  maxStatementTimeSeconds?: number;
}

/** 풀 수치 옵션은 양의 정수만 (0은 mysql2에서 "무제한"·"없음"이 되므로 거부) */
function positiveInt(name: string, value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`풀 옵션 ${name}은(는) 양의 정수여야 합니다`);
  }
  return value;
}

/**
 * mysql2 풀 옵션을 만든다 (순수 함수 — 단위 테스트용으로 분리).
 * URL 형식은 `assertDatabaseUrlFormat`으로 검사한다: 쿼리 문자열이 없으므로 URL이 아래 옵션을 덮어쓰지 못한다.
 * 형식 오류는 URL을 담지 않은 오류로 던진다(mysql2가 `new URL()`의 `ERR_INVALID_URL`(input에 원문)을 던지기 전에).
 */
export function buildPoolOptions(
  url: string,
  options: Omit<CreatePoolOptions, 'timeZone' | 'maxStatementTimeSeconds'> = {},
): mysql.PoolOptions {
  assertDatabaseUrlFormat(url);
  const connectionLimit = positiveInt('connectionLimit', options.connectionLimit ?? POOL_DEFAULTS.connectionLimit);
  // mysql2는 maxIdle < connectionLimit일 때만 유휴 정리 타이머를 켠다 → 항상 이 조건을 지킨다(QA R1-2).
  // 기본은 min(2, connectionLimit - 1): connectionLimit 1(테스트 전용)이면 0 → 반납된 연결은 약 1초 안에 닫힌다.
  const maxIdle = options.maxIdle ?? Math.min(POOL_DEFAULTS.maxIdle, connectionLimit - 1);
  if (!Number.isSafeInteger(maxIdle) || maxIdle < 0 || maxIdle >= connectionLimit) {
    throw new TypeError('풀 옵션 maxIdle은(는) 0 이상 connectionLimit 미만의 정수여야 합니다 (같거나 크면 유휴 정리가 꺼짐)');
  }
  return {
    uri: url,
    connectionLimit,
    maxIdle,
    idleTimeout: positiveInt('idleTimeout', options.idleTimeout ?? POOL_DEFAULTS.idleTimeout),
    queueLimit: positiveInt('queueLimit', options.queueLimit ?? POOL_DEFAULTS.queueLimit),
    connectTimeout: positiveInt('connectTimeout', options.connectTimeout ?? POOL_DEFAULTS.connectTimeout),
    enableKeepAlive: POOL_DEFAULTS.enableKeepAlive,
    keepAliveInitialDelay: POOL_DEFAULTS.keepAliveInitialDelay,
    multipleStatements: POOL_DEFAULTS.multipleStatements,
    // Drizzle은 DATETIME을 문자열로 주고받아 영향이 거의 없지만 드라이버 변환 기준도 UTC로 맞춘다
    timezone: 'Z',
  };
}

/** mysql2 오류에서 로그에 남겨도 되는 값만 (메시지·SQL·파라미터·input은 값이 섞일 수 있어 제외) */
export interface ErrorTags {
  errno: number | undefined;
  code: string | undefined;
}

/** 풀별 마지막 세션 설정 실패 (기동 확인 실패 시 실제 원인을 보여 주기 위해, agy 2) */
const lastSessionSettingsError = new WeakMap<object, ErrorTags>();

export function createPool(url: string, options: CreatePoolOptions = {}): mysql.Pool {
  const { timeZone = SESSION_TIME_ZONE, maxStatementTimeSeconds = SESSION_MAX_STATEMENT_TIME_SECONDS, ...poolTuning } = options;
  if (typeof maxStatementTimeSeconds !== 'number' || !(maxStatementTimeSeconds >= 0 && maxStatementTimeSeconds <= 31_536_000)) {
    throw new TypeError('maxStatementTimeSeconds는 0~31536000 사이의 숫자여야 합니다');
  }
  const settings: SessionSettings = { timeZone, maxStatementTimeSeconds };
  const poolOptions = buildPoolOptions(url, poolTuning);
  let pool: mysql.Pool;
  try {
    pool = mysql.createPool(poolOptions);
  } catch {
    // 형식은 위에서 검사했지만, 드라이버 오류는 URL 원문(input 등)을 담을 수 있으므로 원인을 연결하지 않는다
    throw new Error('DB 풀을 만들지 못했습니다. 접속 URL·풀 옵션을 확인하세요 (원문은 접속 정보가 섞일 수 있어 출력하지 않음)');
  }
  // 새 물리 연결마다 1회. mysql2 promise 풀의 'connection' 이벤트는 타입 선언(promise PoolConnection)과 달리
  // 실제로는 콜백형 core 연결을 넘긴다(lib/base/pool.js) → core API로 호출한다.
  // 연결을 넘겨주기 전에 동기로 실행되므로 이 SET이 그 연결의 첫 명령으로 큐에 들어간다.
  pool.on('connection', (connection) => {
    applySessionSettings(connection as unknown as SessionConnection, settings, (tags) => {
      lastSessionSettingsError.set(pool, tags);
    });
  });
  return pool;
}

/** 세션 설정 훅이 쓰는 core 연결의 최소 형태 (단위 테스트에서 가짜 연결로 대체) */
export type SessionConnection = Pick<CorePoolConnection, 'query' | 'destroy'>;

const logger = new Logger('Database');

function errorTags(err: unknown): ErrorTags {
  const { errno, code } = (err ?? {}) as { errno?: unknown; code?: unknown };
  return {
    errno: typeof errno === 'number' ? errno : undefined,
    code: typeof code === 'string' ? code : undefined,
  };
}

/**
 * 연결에 세션 설정(문자 집합·콜레이션·시간대)을 적용한다. 실패하면 데이터 오염을 막기 위해 연결을 버리고(destroy)
 * 원인을 기록한다. 로그에는 errno·code만 남긴다: 오류 메시지·SQL에 파라미터 값이 섞일 수 있어 넣지 않는다.
 * - 이 연결에 이미 큐잉된 쿼리는 실제 MariaDB 오류가 아니라 "닫힌 연결" 오류로 실패한다(destroy 때문).
 *   그래서 원인(errno·code)은 `onError`로 따로 알린다 → `verifyConnection`이 기동 실패 오류에 반영한다.
 */
export function applySessionSettings(
  connection: SessionConnection,
  settings: SessionSettings,
  onError?: (tags: ErrorTags) => void,
): void {
  const params = [settings.timeZone, settings.maxStatementTimeSeconds];
  connection.query(SESSION_SETTINGS_SQL, params, (err: (Error & { errno?: number; code?: string }) | null) => {
    if (err) {
      const tags = errorTags(err);
      logger.error(
        `세션 설정 실패 → 연결을 폐기합니다 (errno=${tags.errno ?? 'unknown'}, code=${tags.code ?? 'unknown'})`,
      );
      onError?.(tags);
      connection.destroy();
    }
  });
}

/** 기동 확인이 실패한 단계: 접속 자체(`CONNECT`) / 접속 후 세션 설정(`SESSION_SETTINGS`) */
export type DatabaseConnectionStage = 'CONNECT' | 'SESSION_SETTINGS';

/**
 * 기동 시 DB 접속 확인 실패. 메시지에는 errno·code·단계만 넣는다(접속 URL·사용자·비밀번호·서버 메시지 원문 없음).
 * 원인 오류는 `cause`로 연결하지 않는다: Nest가 기동 실패를 출력할 때 오류 객체 속성(원문)이 함께 찍히지 않도록.
 */
export class DatabaseConnectionError extends Error {
  override readonly name = 'DatabaseConnectionError';

  constructor(
    readonly errno: number | undefined,
    readonly code: string | undefined,
    readonly stage: DatabaseConnectionStage = 'CONNECT',
  ) {
    const what = stage === 'SESSION_SETTINGS' ? '세션 설정(SET NAMES·time_zone·max_statement_time)' : '접속 확인(SELECT 1)';
    super(
      `DB ${what}에 실패했습니다 (errno=${errno ?? 'unknown'}, code=${code ?? 'unknown'}). ` +
        (stage === 'SESSION_SETTINGS'
          ? 'DB 서버 버전(콜레이션 utf8mb4_uca1400_ai_ci 지원)과 시간대 설정을 확인하세요'
          : 'DB 서버 실행 여부와 접속 정보(DATABASE_URL 또는 MARIADB_*)를 확인하세요'),
    );
  }
}

/**
 * 풀로 `SELECT 1`을 실행해 접속(세션 설정 포함)을 확인한다. 실패하면 `DatabaseConnectionError`.
 * 세션 설정이 실패했으면(연결이 폐기돼 SELECT는 "닫힌 연결" 오류가 된다) 세션 설정의 errno·code를 원인으로 쓴다.
 */
export async function verifyConnection(pool: Pick<mysql.Pool, 'query'>): Promise<void> {
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    const session = lastSessionSettingsError.get(pool);
    if (session) {
      throw new DatabaseConnectionError(session.errno, session.code, 'SESSION_SETTINGS');
    }
    const { errno, code } = errorTags(err);
    throw new DatabaseConnectionError(errno, code);
  }
}

/**
 * 풀을 만들고 접속을 확인한 뒤 Drizzle 인스턴스를 돌려준다 (앱 기동용, fail fast).
 * - URL 형식 오류는 풀을 만들기 전에 값 없는 오류로 실패한다(`buildPoolOptions`).
 * - 확인에 실패하면 만든 풀을 닫고 `DatabaseConnectionError`를 던진다 → 앱 생성이 실패한다.
 */
export async function connectDatabase(url: string, options: CreatePoolOptions = {}): Promise<Database> {
  const pool = createPool(url, options);
  try {
    await verifyConnection(pool);
  } catch (error) {
    await pool.end().catch(() => undefined); // 닫기 실패는 원래 오류를 가리지 않도록 무시
    throw error;
  }
  return createDatabase(pool);
}

export function createDatabase(pool: mysql.Pool): Database {
  // 주의: mode는 넘기지 않는다. drizzle-orm 0.45.4 isConfig()는 schema 없이 mode만 있으면 설정 객체를 클라이언트로 오인한다
  // (utils.js: `mode !== 'default' || mode !== 'planetscale'` 조건이 항상 참). mode는 schema가 있을 때만 의미가 있다.
  return drizzle({ client: pool });
}
