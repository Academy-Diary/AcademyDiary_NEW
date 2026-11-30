/**
 * DB 연결 (mysql2 풀 + Drizzle 인스턴스).
 *
 * 규칙 (docs/dba/changes/2026-11-30-orm-review.md 조건 C1~C7, docs/dba/changes/2026-11-30-poc-drizzle.md §8)
 * - 접속 정보(URL)는 `env.ts`의 `resolveDatabaseUrl()`로 만든다 (환경변수 규칙은 env.ts 한 곳).
 * - 세션 시간대: 연결마다 `SET time_zone = '+00:00'` (서버 설정에 의존하지 않음. DATETIME = UTC).
 *   실패하면 연결을 버리고 errno·code만 로그로 남긴다(쿼리 파라미터·접속 정보는 로그에 넣지 않는다).
 * - `db.query`(관계형 쿼리) 금지 → drizzle()에 schema를 넘기지 않는다. `db.query.xxx`는 타입 오류가 된다.
 */
import { Logger } from '@nestjs/common';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import type { PoolConnection as CorePoolConnection } from 'mysql2';
import mysql from 'mysql2/promise';

/** `$client`(mysql2 promise 풀)는 DrizzleModule이 종료 시 닫는다 */
export type Database = MySql2Database & { $client: mysql.Pool };
/** `db.transaction()` 콜백이 받는 트랜잭션 객체 */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** 일반 연결과 트랜잭션을 모두 받는 함수용 */
export type DbOrTx = Database | Transaction;

/** 앱 세션 시간대. DATETIME 컬럼은 UTC로 저장한다 (C3) */
export const SESSION_TIME_ZONE = '+00:00';

export interface CreatePoolOptions {
  connectionLimit?: number;
  /** 테스트에서 연결 훅 동작을 확인할 때만 바꾼다 */
  timeZone?: string;
}

export function createPool(url: string, options: CreatePoolOptions = {}) {
  const timeZone = options.timeZone ?? SESSION_TIME_ZONE;
  const pool = mysql.createPool({
    uri: url,
    connectionLimit: options.connectionLimit ?? 10,
    // Drizzle은 DATETIME을 문자열로 주고받아 영향이 거의 없지만 드라이버 변환 기준도 UTC로 맞춘다
    timezone: 'Z',
  });
  // 새 물리 연결마다 1회. mysql2 promise 풀의 'connection' 이벤트는 타입 선언(promise PoolConnection)과 달리
  // 실제로는 콜백형 core 연결을 넘긴다(lib/base/pool.js) → core API로 호출한다.
  // 연결을 넘겨주기 전에 동기로 실행되므로 이 SET이 그 연결의 첫 명령으로 큐에 들어간다.
  pool.on('connection', (connection) => {
    applySessionTimeZone(connection as unknown as SessionConnection, timeZone);
  });
  return pool;
}

/** 시간대 훅이 쓰는 core 연결의 최소 형태 (단위 테스트에서 가짜 연결로 대체) */
export type SessionConnection = Pick<CorePoolConnection, 'query' | 'destroy'>;

const logger = new Logger('Database');

/**
 * 연결에 세션 시간대를 설정한다. 실패하면 데이터 오염을 막기 위해 연결을 버리고(destroy) 원인을 기록한다.
 * 로그에는 errno·code만 남긴다: 오류 메시지·SQL에 파라미터 값이 섞일 수 있어 넣지 않는다.
 */
export function applySessionTimeZone(connection: SessionConnection, timeZone: string): void {
  connection.query('SET time_zone = ?', [timeZone], (err: (Error & { errno?: number; code?: string }) | null) => {
    if (err) {
      logger.error(
        `세션 시간대 설정 실패 → 연결을 폐기합니다 (errno=${err.errno ?? 'unknown'}, code=${err.code ?? 'unknown'})`,
      );
      connection.destroy();
    }
  });
}

export function createDatabase(pool: mysql.Pool): Database {
  // 주의: mode는 넘기지 않는다. drizzle-orm 0.45.4 isConfig()는 schema 없이 mode만 있으면 설정 객체를 클라이언트로 오인한다
  // (utils.js: `mode !== 'default' || mode !== 'planetscale'` 조건이 항상 참). mode는 schema가 있을 때만 의미가 있다.
  return drizzle({ client: pool });
}
