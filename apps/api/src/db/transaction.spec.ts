import { DrizzleQueryError } from 'drizzle-orm';

import type { Database, Transaction } from './database.js';
import { getDbErrno, isRetryableTransactionError, runInTransaction } from './transaction.js';

const dbError = (errno: number) => new DrizzleQueryError('select 1', [], Object.assign(new Error(`errno ${errno}`), { errno }));

function fakeDb(outcomes: (Error | string)[]) {
  const transaction = vi.fn(async () => {
    const next = outcomes.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  return { db: { transaction } as unknown as Database, transaction };
}

describe('getDbErrno', () => {
  it('DrizzleQueryError는 cause.errno를 꺼낸다', () => {
    expect(getDbErrno(dbError(1213))).toBe(1213);
  });
  it('드라이버 오류를 직접 받으면 errno를 꺼낸다', () => {
    expect(getDbErrno(Object.assign(new Error('x'), { errno: 1062 }))).toBe(1062);
  });
  it('errno가 없으면 undefined', () => {
    expect(getDbErrno(new Error('x'))).toBeUndefined();
    expect(getDbErrno(new DrizzleQueryError('q', []))).toBeUndefined();
    expect(getDbErrno(null)).toBeUndefined();
  });
});

describe('isRetryableTransactionError', () => {
  it.each([
    [1213, true],
    [1020, true],
    [1205, false],
    [1062, false],
  ])('errno %i → %s', (errno, expected) => {
    expect(isRetryableTransactionError(dbError(errno))).toBe(expected);
  });
});

describe('runInTransaction', () => {
  const fn = async () => 'unused';

  it('READ COMMITTED를 명시해 실행하고 결과를 돌려준다', async () => {
    const { db, transaction } = fakeDb(['ok']);
    await expect(runInTransaction(db, fn)).resolves.toBe('ok');
    expect(transaction).toHaveBeenCalledWith(fn, { isolationLevel: 'read committed' });
  });

  it('1213·1020이면 다시 실행한다', async () => {
    const { db, transaction } = fakeDb([dbError(1213), dbError(1020), 'ok']);
    await expect(runInTransaction(db, fn, { backoffMs: 0 })).resolves.toBe('ok');
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it('최대 시도 횟수(기본 3)를 넘으면 마지막 오류를 던진다', async () => {
    const last = dbError(1213);
    const { db, transaction } = fakeDb([dbError(1213), dbError(1213), last, 'ok']);
    await expect(runInTransaction(db, fn, { backoffMs: 0 })).rejects.toBe(last);
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it('1205(잠금 대기 초과)와 일반 오류는 재시도하지 않는다', async () => {
    const timeout = dbError(1205);
    const a = fakeDb([timeout, 'ok']);
    await expect(runInTransaction(a.db, fn, { backoffMs: 0 })).rejects.toBe(timeout);
    expect(a.transaction).toHaveBeenCalledTimes(1);

    const plain = new Error('업무 오류');
    const b = fakeDb([plain, 'ok']);
    await expect(runInTransaction(b.db, fn, { backoffMs: 0 })).rejects.toBe(plain);
    expect(b.transaction).toHaveBeenCalledTimes(1);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('maxAttempts %s는 실행 전에 RangeError', async (maxAttempts) => {
    const { db, transaction } = fakeDb(['ok']);
    await expect(runInTransaction(db, fn, { maxAttempts })).rejects.toBeInstanceOf(RangeError);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('maxAttempts 1이면 재시도하지 않는다', async () => {
    const first = dbError(1213);
    const { db, transaction } = fakeDb([first, 'ok']);
    await expect(runInTransaction(db, fn, { maxAttempts: 1, backoffMs: 0 })).rejects.toBe(first);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('트랜잭션 객체(tx)를 넘기면 컴파일 오류이고, 런타임에서도 TypeError (SAVEPOINT로 격리 수준·재시도가 무력화되는 것 방지)', async () => {
    // 실제 MySqlTransaction 인스턴스를 DB 없이 만든다 (생성자는 접속하지 않는다)
    const { MySqlTransaction } = await import('drizzle-orm/mysql-core');
    const transaction = vi.fn();
    const tx = Object.assign(Object.create(MySqlTransaction.prototype) as Transaction, { transaction });

    // @ts-expect-error — Transaction은 Database가 아니다 ($client 없음). 이 줄이 컴파일되면 타입 방어가 깨진 것
    await expect(runInTransaction(tx, fn)).rejects.toThrow(TypeError);
    expect(transaction).not.toHaveBeenCalled();
  });
});
