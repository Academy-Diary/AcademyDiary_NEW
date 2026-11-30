/**
 * 트랜잭션 실행 + 재시도 헬퍼.
 *
 * 규칙 (C2, docs/dba/changes/2026-11-30-poc-drizzle.md §3.6·§8)
 * - 격리 수준은 항상 READ COMMITTED를 명시한다.
 * - 1213(교착)·1020(RR 스냅샷 충돌)이면 트랜잭션 전체를 다시 실행한다(기본 최대 3회 시도).
 * - 1205(잠금 대기 시간 초과)는 재시도하지 않는다.
 * - Drizzle 0.45는 드라이버 오류를 `DrizzleQueryError`로 감싸고 원래 오류를 `cause`에 둔다 → errno는 `cause.errno`.
 * - 콜백은 재실행될 수 있으므로 트랜잭션 밖 부수효과(푸시 발송 등)를 콜백 안에서 하지 않는다.
 * - 첫 인자는 최상위 `Database`만 받는다. 트랜잭션 객체(tx)를 넘기면 SAVEPOINT가 되어 격리 수준이 무시되고
 *   교착 시 바깥 트랜잭션이 통째로 롤백돼 재시도도 되지 않는다 → 타입(컴파일 오류)과 런타임 양쪽에서 막는다.
 *   트랜잭션 안에서 다른 서비스 함수를 부를 때는 `DbOrTx`로 tx를 그대로 넘긴다.
 */
import { DrizzleQueryError } from 'drizzle-orm';
import { MySqlTransaction } from 'drizzle-orm/mysql-core';

import type { Database, Transaction } from './database.js';

export const MariaDbErrno = {
  /** ER_LOCK_DEADLOCK */
  DEADLOCK: 1213,
  /** ER_CHECKREAD — REPEATABLE READ에서 읽은 뒤 다른 트랜잭션이 바꾼 행을 갱신 */
  RECORD_CHANGED: 1020,
  /** ER_LOCK_WAIT_TIMEOUT — 재시도 대상 아님 */
  LOCK_WAIT_TIMEOUT: 1205,
  /** ER_DUP_ENTRY */
  DUP_ENTRY: 1062,
} as const;

const RETRYABLE_ERRNOS: ReadonlySet<number> = new Set([MariaDbErrno.DEADLOCK, MariaDbErrno.RECORD_CHANGED]);

/** 오류에서 MariaDB errno를 꺼낸다 (`DrizzleQueryError.cause.errno` 또는 드라이버 오류의 `errno`) */
export function getDbErrno(error: unknown): number | undefined {
  const target = error instanceof DrizzleQueryError ? error.cause : error;
  const errno = (target as { errno?: unknown } | null | undefined)?.errno;
  return typeof errno === 'number' ? errno : undefined;
}

export function isRetryableTransactionError(error: unknown): boolean {
  const errno = getDbErrno(error);
  return errno !== undefined && RETRYABLE_ERRNOS.has(errno);
}

export interface RunInTransactionOptions {
  /** 첫 시도 포함 최대 시도 횟수 (정수 1 이상, 기본 3) */
  maxAttempts?: number;
  /** 재시도 전 대기(ms) 기준값. 시도마다 늘리고 무작위 지연을 더한다 (기본 20) */
  backoffMs?: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** READ COMMITTED 트랜잭션으로 `fn`을 실행하고 1213·1020이면 다시 실행한다 */
export async function runInTransaction<T>(
  db: Database,
  fn: (tx: Transaction) => Promise<T>,
  options: RunInTransactionOptions = {},
): Promise<T> {
  if (db instanceof MySqlTransaction) {
    throw new TypeError('runInTransaction에는 트랜잭션 객체(tx)를 넘길 수 없습니다. 최상위 Database를 넘기세요.');
  }
  const maxAttempts = options.maxAttempts ?? 3;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new RangeError(`maxAttempts는 1 이상의 정수여야 합니다 (현재: ${maxAttempts})`);
  }
  const backoffMs = options.backoffMs ?? 20;
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(fn, { isolationLevel: 'read committed' });
    } catch (error) {
      if (attempt >= maxAttempts || !isRetryableTransactionError(error)) {
        throw error;
      }
      await sleep(backoffMs * attempt + Math.floor(Math.random() * backoffMs));
    }
  }
}
