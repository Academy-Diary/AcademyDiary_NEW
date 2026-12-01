/**
 * DB 연결 기반(DbModule·연결 풀·세션 시간대·트랜잭션 헬퍼)을 실제 테스트 DB로 확인한다.
 * - 업무 테이블에 의존하지 않는다: SELECT·세션 변수, 그리고 교착 재현용 임시 테이블만 쓴다.
 * - 교착(1213)은 두 연결이 같은 행을 잠가야 하므로 연결별 TEMPORARY TABLE로는 만들 수 없다
 *   → 실행마다 고유한 이름의 테이블을 만들고, 이 파일이 만든 그 테이블만 afterAll에서 지운다.
 *   강제 종료로 afterAll이 돌지 못해 남은 테이블은 다음 실행의 globalSetup이 접두사로 찾아 지운다.
 */
import { type INestApplication, Logger } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { DrizzleQueryError, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import type { App } from 'supertest/types.js';
import { inject } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { createDatabase, createPool, type Database } from '../src/db/database.js';
import { getDbErrno, runInTransaction } from '../src/db/transaction.js';
import { countAppliedMigrations } from './setup/global-setup.js';
import { deadlockProbeTableName, MIGRATIONS_FOLDER, MIGRATIONS_TABLE } from './setup/test-database-url.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Rows<T> = [T[]];

describe('DB 연결 기반 (실제 테스트 DB)', () => {
  let app: INestApplication<App> | undefined;
  let db: Database;
  const testDbName = new URL(inject('testDatabaseUrl')).pathname.slice(1);
  /** 교착 재현용 테이블. 실행마다 고유 이름이며 이 파일이 만든 것만 지운다 (강제 종료로 남으면 globalSetup이 정리) */
  const probeTable = deadlockProbeTableName();
  let probeCreated = false;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get<Database>(getDrizzleToken());
  });

  afterAll(async () => {
    try {
      if (probeCreated) {
        await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(probeTable)}`);
      }
    } finally {
      await app?.close(); // 정리가 실패해도 앱·풀은 닫는다 (DrizzleModule이 풀을 닫는다)
    }
  });

  describe('마이그레이션 (globalSetup)', () => {
    it('폴더의 마이그레이션이 모두 적용돼 있고, 다시 실행해도 이력이 늘지 않는다', async () => {
      const inFolder = inject('migrationsInFolder');
      expect(inject('migrationsApplied')).toBeGreaterThanOrEqual(inFolder);
      if (inFolder === 0) {
        return; // 적용할 마이그레이션이 없으면 globalSetup이 migrate를 건너뛴다
      }
      const connection = await db.$client.getConnection();
      try {
        const single = drizzle({ client: connection });
        await migrate(single, { migrationsFolder: MIGRATIONS_FOLDER, migrationsTable: MIGRATIONS_TABLE });
        expect(await countAppliedMigrations(single)).toBe(inject('migrationsApplied'));
      } finally {
        connection.release();
      }
    });
  });

  describe('연결·세션', () => {
    it('DbModule이 테스트 DB에 접속하고 세션 시간대가 +00:00이다', async () => {
      const [rows] = (await db.execute(
        sql`SELECT DATABASE() AS db, @@session.time_zone AS tz`,
      )) as unknown as Rows<{ db: string; tz: string }>;
      expect(rows[0]).toEqual({ db: testDbName, tz: '+00:00' });
      expect(testDbName.endsWith('_test')).toBe(true);
    });

    it('연결 훅이 새 연결마다 SET time_zone을 실행한다 (+09:00으로 바꿔 확인)', async () => {
      const pool = createPool(inject('testDatabaseUrl'), { connectionLimit: 2, timeZone: '+09:00' });
      try {
        const kst = createDatabase(pool);
        // 두 연결을 동시에 써서 연결 2개 모두 훅이 적용되는지 확인
        const results = await Promise.all(
          [0, 1].map(() =>
            kst.transaction(async (tx) => {
              const [rows] = (await tx.execute(
                sql`SELECT @@session.time_zone AS tz, CONNECTION_ID() AS cid`,
              )) as unknown as Rows<{ tz: string; cid: number }>;
              await sleep(50);
              return rows[0]!;
            }),
          ),
        );
        expect(results.map((r) => r.tz)).toEqual(['+09:00', '+09:00']);
        expect(new Set(results.map((r) => r.cid)).size).toBe(2);
      } finally {
        await pool.end();
      }
    });

    it('시간대 설정이 실패하면 그 연결의 쿼리는 실패하고, errno만 로그로 남는다 (설정값은 로그에 없음)', async () => {
      const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const pool = createPool(inject('testDatabaseUrl'), { connectionLimit: 1, timeZone: 'No/Such_Zone' });
      try {
        await expect(createDatabase(pool).execute(sql`SELECT 1 AS one`)).rejects.toThrow();
        expect(errorLog).toHaveBeenCalledTimes(1);
        const message = String(errorLog.mock.calls[0]![0]);
        expect(message).toContain('errno=1298'); // ER_UNKNOWN_TIME_ZONE
        expect(message).not.toContain('No/Such_Zone');
      } finally {
        errorLog.mockRestore();
        await pool.end();
      }
    });

    it('db.query(관계형 쿼리)는 schema를 넘기지 않아 쓸 수 없다', () => {
      // @ts-expect-error — schema 미등록이라 db.query.anything은 타입 오류 (db.query 금지 규칙을 타입으로 강제)
      expect(db.query.anything).toBeUndefined();
    });

    it('DB 오류는 DrizzleQueryError로 감싸지고 errno는 cause에 있다', async () => {
      const error = await db.execute(sql`SELECT * FROM ${sql.identifier('no_such_table_e2e')}`).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(DrizzleQueryError);
      expect((error as { errno?: number }).errno).toBeUndefined();
      expect(getDbErrno(error)).toBe(1146); // ER_NO_SUCH_TABLE
    });
  });

  describe('runInTransaction', () => {
    it('실제 트랜잭션 객체(tx)를 넘기면 TypeError (중첩 시 SAVEPOINT로 격리·재시도가 무력화되는 것 방지)', async () => {
      const inner = vi.fn(async () => 'inner');
      const error = await runInTransaction(db, async (tx) => {
        // @ts-expect-error — Transaction은 Database가 아니다
        return runInTransaction(tx, inner);
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TypeError);
      expect(inner).not.toHaveBeenCalled();
    });

    it('결과를 돌려주고, 콜백 오류면 롤백한다 (임시 테이블로 확인)', async () => {
      // TEMPORARY TABLE은 연결 전용 → 한 연결을 고정해 확인
      const connection = await db.$client.getConnection();
      try {
        const single = drizzle({ client: connection }) as unknown as Database;
        await single.execute(sql`CREATE TEMPORARY TABLE e2e_tmp_rollback (id INT PRIMARY KEY) ENGINE=InnoDB`);
        await expect(
          runInTransaction(single, async (tx) => {
            await tx.execute(sql`INSERT INTO e2e_tmp_rollback (id) VALUES (1)`);
            throw new Error('업무 오류');
          }),
        ).rejects.toThrow('업무 오류');
        const committed = await runInTransaction(single, async (tx) => {
          await tx.execute(sql`INSERT INTO e2e_tmp_rollback (id) VALUES (2)`);
          return 'ok';
        });
        expect(committed).toBe('ok');
        const [rows] = (await single.execute(sql`SELECT id FROM e2e_tmp_rollback ORDER BY id`)) as unknown as Rows<{
          id: number;
        }>;
        expect(rows).toEqual([{ id: 2 }]);
        await single.execute(sql`DROP TEMPORARY TABLE e2e_tmp_rollback`);
      } finally {
        connection.release();
      }
    });

    describe('실제 교착(1213) 재시도', () => {
      const table = probeTable;

      beforeAll(async () => {
        await db.execute(sql`CREATE TABLE ${sql.identifier(table)} (id INT PRIMARY KEY, v INT NOT NULL) ENGINE=InnoDB`);
        probeCreated = true;
        await db.execute(sql`INSERT INTO ${sql.identifier(table)} (id, v) VALUES (1, 0), (2, 0), (3, 0), (4, 0)`);
      });

      /** 두 트랜잭션이 a→b, b→a 순서로 잠가 교착을 만든다. 첫 시도에서만 대기해 재시도 때는 교착이 나지 않는다 */
      const lockBoth = (first: number, second: number, attempts: { n: number }, maxAttempts?: number) =>
        runInTransaction(
          db,
          async (tx) => {
            attempts.n++;
            await tx.execute(sql`SELECT id FROM ${sql.identifier(table)} WHERE id = ${first} FOR UPDATE`);
            if (attempts.n === 1) await sleep(300);
            await tx.execute(sql`SELECT id FROM ${sql.identifier(table)} WHERE id = ${second} FOR UPDATE`);
            await tx.execute(sql`UPDATE ${sql.identifier(table)} SET v = v + 1 WHERE id = ${second}`);
            return attempts.n;
          },
          { maxAttempts, backoffMs: 10 },
        );

      it('교착에서 진 트랜잭션을 다시 실행해 둘 다 성공한다', async () => {
        const ca = { n: 0 };
        const cb = { n: 0 };
        const results = await Promise.allSettled([lockBoth(1, 2, ca), lockBoth(2, 1, cb)]);
        expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
        expect(ca.n + cb.n).toBe(3); // 한쪽이 1번 재시도
      });

      it('재시도를 끄면(maxAttempts 1) 한쪽이 DrizzleQueryError(1213)로 실패한다', async () => {
        const results = await Promise.allSettled([lockBoth(3, 4, { n: 0 }, 1), lockBoth(4, 3, { n: 0 }, 1)]);
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(DrizzleQueryError);
        expect(getDbErrno(rejected[0]!.reason)).toBe(1213);
      });
    });
  });
});
