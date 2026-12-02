/**
 * DB 오류 분류 — 응답 상태 결정용 (00-common 5.2: 503 = DB 연결 불가·점검).
 *
 * 503 `SERVICE_UNAVAILABLE`로 보는 것 (원인 체인 어디에 있어도)
 * - 연결 계열 code: 접속 거부·시간 초과·끊김 등(Node 시스템 오류·mysql2 프로토콜 오류)
 * - errno 1040(ER_CON_COUNT_ERROR)·1203(ER_TOO_MANY_USER_CONNECTIONS): 서버 연결 수 초과
 * - errno 1053(ER_SERVER_SHUTDOWN, 서버 종료 중)·1927(ER_CONNECTION_KILLED, 연결이 끊김): 연결 불가·점검과 같은 상태(QA B3-11).
 *   실측(MariaDB 11.8.10 + mysql2 3.24.6): `KILL CONNECTION`은 실행 중·유휴 연결 모두 `PROTOCOL_CONNECTION_LOST`로, 그 뒤 명령은
 *   "closed state" 문구로 나타나 이미 503이다. 1053·1927 오류 패킷이 그대로 올라오는 경우(서버 종료 중 실행된 문장 등)를 위해 errno로도 판별한다.
 * - errno 1969(ER_STATEMENT_TIMEOUT): `max_statement_time`(10초, 세션 설정) 초과 · errno 1205(ER_LOCK_WAIT_TIMEOUT): 잠금 대기 초과
 *   — 사용자 결정(2026-12-02): 둘 다 503. 잠금 대기·부하로 DB가 제때 응답하지 못한 상태(00-common 5.2 "DB 쿼리 시간 초과").
 *   앱 풀에서는 잠금 대기도 보통 10초에 1969로 먼저 끝나고, 1205는 `innodb_lock_wait_timeout`을 줄인 경우 등에 난다.
 *   (mysql2 3.24.6에는 1969의 code 이름이 없어 errno로만 판별한다. sqlState 70100은 KILL QUERY 1317과 같아 쓰지 않는다)
 * - mysql2 풀의 **code 없는 일반 Error** 고정 문구(QA B2-4, mysql2 3.24.6 lib/base/pool.js·connection.js):
 *   `Queue limit reached.`(대기열 상한 100 초과) · `Pool is closed.`(종료 중) ·
 *   `Can't add new command when connection is in closed state`(끊긴 연결에 명령)
 *   → 문구가 바뀌면 spec의 고정 테스트가 실패해 알린다.
 * 그 밖의 DB 오류(1062 중복 등 서비스가 처리하지 않은 것)는 500 `INTERNAL_ERROR`.
 */
import { causeChain } from './cause-chain.js';

export const DB_UNAVAILABLE_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_SEQUENCE_TIMEOUT',
  'ER_CON_COUNT_ERROR',
  'ER_SERVER_SHUTDOWN',
  'ER_LOCK_WAIT_TIMEOUT',
]);

export const DbUnavailableErrno = {
  /** ER_CON_COUNT_ERROR */
  TOO_MANY_CONNECTIONS: 1040,
  /** ER_TOO_MANY_USER_CONNECTIONS */
  TOO_MANY_USER_CONNECTIONS: 1203,
  /** ER_SERVER_SHUTDOWN — 서버 종료 중 */
  SERVER_SHUTDOWN: 1053,
  /** ER_CONNECTION_KILLED — 연결이 강제로 끊김 */
  CONNECTION_KILLED: 1927,
  /** ER_STATEMENT_TIMEOUT — max_statement_time 초과 */
  STATEMENT_TIMEOUT: 1969,
  /** ER_LOCK_WAIT_TIMEOUT — 잠금 대기 초과 (트랜잭션 재시도 대상은 아님 — transaction.ts) */
  LOCK_WAIT_TIMEOUT: 1205,
} as const;

const DB_UNAVAILABLE_ERRNOS: ReadonlySet<number> = new Set(Object.values(DbUnavailableErrno));

/** mysql2 풀·연결의 code 없는 오류 문구 (정확히 일치할 때만) */
export const POOL_ERROR_MESSAGES = {
  QUEUE_LIMIT: 'Queue limit reached.',
  POOL_CLOSED: 'Pool is closed.',
  CONNECTION_CLOSED: "Can't add new command when connection is in closed state",
} as const;
export type PoolErrorKind = keyof typeof POOL_ERROR_MESSAGES;

const POOL_KIND_BY_MESSAGE = new Map<string, PoolErrorKind>(
  Object.entries(POOL_ERROR_MESSAGES).map(([kind, message]) => [message, kind as PoolErrorKind]),
);

/** code·errno 없는 일반 `Error`이고 메시지가 고정 문구와 정확히 같으면 그 종류 */
export function classifyPoolMessage(error: Error): PoolErrorKind | undefined {
  const { code, errno } = error as { code?: unknown; errno?: unknown };
  if (error.constructor !== Error || code !== undefined || errno !== undefined) {
    return undefined;
  }
  return POOL_KIND_BY_MESSAGE.get(error.message);
}

/** DB를 쓸 수 없는 상태(→ 503)인지 */
export function isDbUnavailableError(error: unknown): boolean {
  for (const link of causeChain(error)) {
    if (typeof link !== 'object' || link === null) {
      continue;
    }
    const { code, errno } = link as { code?: unknown; errno?: unknown };
    if (typeof code === 'string' && DB_UNAVAILABLE_CODES.has(code)) return true;
    if (typeof errno === 'number' && DB_UNAVAILABLE_ERRNOS.has(errno)) return true;
    if (link instanceof Error && classifyPoolMessage(link)) return true;
  }
  return false;
}
