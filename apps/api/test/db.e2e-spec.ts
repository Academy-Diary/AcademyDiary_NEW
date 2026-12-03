/**
 * DB 연결 기반(DbModule·연결 풀·세션 설정(콜레이션·시간대)·기동 시 접속 확인·트랜잭션 헬퍼)을 실제 테스트 DB로 확인한다.
 * - 업무 테이블에 의존하지 않는다: SELECT·세션 변수, 그리고 교착 재현용 임시 테이블만 쓴다.
 * - 교착(1213)은 두 연결이 같은 행을 잠가야 하므로 연결별 TEMPORARY TABLE로는 만들 수 없다
 *   → 실행마다 고유한 이름의 테이블을 만들고, 이 파일이 만든 그 테이블만 afterAll에서 지운다.
 *   강제 종료로 afterAll이 돌지 못해 남은 테이블은 다음 실행의 globalSetup이 접두사로 찾아 지운다.
 */
import { inspect } from 'node:util';

import { type INestApplication, Logger } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { DrizzleQueryError, sql, TransactionRollbackError } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import mysql from 'mysql2/promise';
import type { App } from 'supertest/types.js';
import { inject } from 'vitest';

import { AppModule } from '../src/app.module.js';
import {
  connectDatabase,
  createDatabase,
  createPool,
  type Database,
  DatabaseConnectionError,
  SESSION_COLLATION,
  SESSION_MAX_STATEMENT_TIME_SECONDS,
} from '../src/db/database.js';
import { getDbErrno, runInTransaction } from '../src/db/transaction.js';
import { countAppliedMigrations } from './setup/global-setup.js';
import { deadlockProbeTableName, MIGRATIONS_FOLDER, MIGRATIONS_TABLE } from './setup/test-database-url.js';
import { createTestApp, testAppConfig } from './support/test-app.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Nest ExceptionHandler·로거처럼 오류 객체를 통째로 출력했을 때의 문자열 (속성·cause 포함) */
const dump = (error: unknown) => inspect(error, { depth: 10, showHidden: true });

type Rows<T> = [T[]];

describe('DB 연결 기반 (실제 테스트 DB)', () => {
  let app: INestApplication<App> | undefined;
  let db: Database;
  const testDbName = new URL(inject('testDatabaseUrl')).pathname.slice(1);
  /** 교착 재현용 테이블. 실행마다 고유 이름이며 이 파일이 만든 것만 지운다 (강제 종료로 남으면 globalSetup이 정리) */
  const probeTable = deadlockProbeTableName();
  let probeCreated = false;

  beforeAll(async () => {
    app = await createTestApp(); // 운영과 같은 configureApp 구성 (test/support/test-app.ts)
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

    it('연결 콜레이션이 DB 기본(utf8mb4_uca1400_ai_ci)이고 시간대가 +00:00이다 (Q-9 SET NAMES 훅)', async () => {
      const [rows] = (await db.execute(
        sql`SELECT @@collation_connection AS collation, @@character_set_connection AS conn,
                   @@character_set_client AS client, @@character_set_results AS results,
                   @@session.time_zone AS tz, COLLATION('a') AS literal,
                   @@collation_database AS dbCollation`,
      )) as unknown as Rows<Record<string, string>>;
      expect(rows[0]).toEqual({
        collation: 'utf8mb4_uca1400_ai_ci',
        conn: 'utf8mb4',
        client: 'utf8mb4',
        results: 'utf8mb4',
        tz: '+00:00',
        literal: 'utf8mb4_uca1400_ai_ci', // 문자열 리터럴도 DB 기준 콜레이션을 따른다
        dbCollation: SESSION_COLLATION, // DB 기본 콜레이션과 같다
      });
    });

    it('세션 max_statement_time이 10초다 (QA B2-3 사용자 결정, 서버 전역 값과 무관)', async () => {
      const [rows] = (await db.execute(
        sql`SELECT @@session.max_statement_time AS session`,
      )) as unknown as Rows<{ session: number | string }>;
      expect(Number(rows[0]!.session)).toBe(SESSION_MAX_STATEMENT_TIME_SECONDS);
    });

    it('max_statement_time은 SELECT만이 아니라 UPDATE·잠금 대기에도 적용되고(1969), 트랜잭션은 그 문장만 실패한다', async () => {
      // probe 이름 규칙을 지켜야 강제 종료로 남아도 globalSetup이 지운다 (시각을 달리해 교착 probe와 구분)
      const table = deadlockProbeTableName(process.pid, Date.now() + 1);
      const pool = createPool(inject('testDatabaseUrl'), { connectionLimit: 2, maxStatementTimeSeconds: 0.5 });
      const holder = await db.$client.getConnection(); // 앱 풀(10초) 연결로 행 잠금을 잡는다
      try {
        await db.execute(sql`CREATE TABLE ${sql.identifier(table)} (id INT PRIMARY KEY, v INT NOT NULL)`);
        await db.execute(sql`INSERT INTO ${sql.identifier(table)} VALUES (1, 0)`);
        const short = createDatabase(pool);
        const errnoOf = async (run: () => Promise<unknown>) => {
          try {
            await run();
            return 'ok';
          } catch (error) {
            return getDbErrno(error);
          }
        };
        expect(await errnoOf(() => short.execute(sql`SELECT SLEEP(2)`))).toBe(1969);
        expect(await errnoOf(() => short.execute(sql`UPDATE ${sql.identifier(table)} SET v = SLEEP(2) WHERE id = 1`))).toBe(1969);
        // 다른 연결이 행을 잠근 동안의 UPDATE: innodb_lock_wait_timeout(1205)보다 먼저 1969
        await holder.query('START TRANSACTION');
        await holder.query(`SELECT * FROM \`${table}\` WHERE id = 1 FOR UPDATE`);
        expect(await errnoOf(() => short.execute(sql`UPDATE ${sql.identifier(table)} SET v = 9 WHERE id = 1`))).toBe(1969);
        await holder.query('ROLLBACK');
        // 트랜잭션 안: 시간 초과 문장만 실패하고, 트랜잭션은 열린 채 앞 문장 결과가 보인다
        let observed: { timedOut: unknown; n: number; open: number } | undefined;
        await short
          .transaction(async (tx) => {
            await tx.execute(sql`INSERT INTO ${sql.identifier(table)} VALUES (2, 0)`);
            const timedOut = await errnoOf(() => tx.execute(sql`SELECT SLEEP(2)`));
            const [rows] = (await tx.execute(
              sql`SELECT COUNT(*) AS n, @@in_transaction AS open FROM ${sql.identifier(table)} WHERE id = 2`,
            )) as unknown as Rows<{ n: number; open: number }>;
            observed = { timedOut, n: Number(rows[0]!.n), open: Number(rows[0]!.open) };
            tx.rollback(); // 확인만 하고 되돌린다 (TransactionRollbackError로 끝남)
          })
          .catch((error: unknown) => {
            if (!(error instanceof TransactionRollbackError)) throw error;
          });
        expect(observed).toEqual({ timedOut: 1969, n: 1, open: 1 });
        const [after] = (await db.execute(
          sql`SELECT COUNT(*) AS n FROM ${sql.identifier(table)} WHERE id = 2`,
        )) as unknown as Rows<{ n: number }>;
        expect(Number(after[0]!.n)).toBe(0); // 롤백됨
      } finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        holder.release();
        await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(table)}`);
        await pool.end();
      }
    });

    it('한글·이모지(4바이트)가 연결을 거쳐 그대로 왕복한다', async () => {
      const text = '아카데미 다이어리 📚';
      const [rows] = (await db.execute(sql`SELECT ${text} AS t, CHAR_LENGTH(${text}) AS n`)) as unknown as Rows<{
        t: string;
        n: number;
      }>;
      expect(rows[0]).toEqual({ t: text, n: 11 }); // 코드 포인트 기준: 한글 8 + 공백 2 + 이모지 1
    });

    it('연결 훅이 새 연결마다 세션 설정을 실행한다 (+09:00으로 바꿔 확인, 콜레이션도 연결마다 적용)', async () => {
      const pool = createPool(inject('testDatabaseUrl'), { connectionLimit: 2, timeZone: '+09:00' });
      try {
        const kst = createDatabase(pool);
        // 두 연결을 동시에 써서 연결 2개 모두 훅이 적용되는지 확인
        const results = await Promise.all(
          [0, 1].map(() =>
            kst.transaction(async (tx) => {
              const [rows] = (await tx.execute(
                sql`SELECT @@session.time_zone AS tz, @@collation_connection AS collation, CONNECTION_ID() AS cid`,
              )) as unknown as Rows<{ tz: string; collation: string; cid: number }>;
              await sleep(50);
              return rows[0]!;
            }),
          ),
        );
        expect(results.map((r) => r.tz)).toEqual(['+09:00', '+09:00']);
        expect(results.map((r) => r.collation)).toEqual([SESSION_COLLATION, SESSION_COLLATION]);
        expect(new Set(results.map((r) => r.cid)).size).toBe(2);
      } finally {
        await pool.end();
      }
    });

    it('세션 설정이 실패하면 그 연결의 쿼리는 실패하고, errno만 로그로 남는다 (설정값은 로그에 없음)', async () => {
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

  describe('풀 동작 (QA Q-7·B2-2·B2-5 — 설정값이 아니라 실제 동작으로 확인)', () => {
    /** 서버에 살아 있는 연결 ID 중 주어진 것들의 수 (별도 연결인 앱 풀로 조회) */
    async function aliveCount(ids: number[]): Promise<number> {
      const [rows] = (await db.execute(
        sql`SELECT COUNT(*) AS c FROM information_schema.PROCESSLIST WHERE ID IN (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      )) as unknown as Rows<{ c: number }>;
      return Number(rows[0]!.c);
    }

    /** 조건이 참이 될 때까지 짧게 확인을 반복한다 (제한 시간 안에 안 되면 마지막 값을 돌려준다) */
    async function waitFor<T>(read: () => Promise<T>, done: (v: T) => boolean, timeoutMs: number): Promise<T> {
      const deadline = Date.now() + timeoutMs;
      let value = await read();
      while (!done(value) && Date.now() < deadline) {
        await sleep(100);
        value = await read();
      }
      return value;
    }

    /** 연결 n개를 동시에 잡아 각 CONNECTION_ID를 얻은 뒤 모두 반납한다 */
    async function openConnections(pool: ReturnType<typeof createPool>, n: number): Promise<number[]> {
      const conns = await Promise.all(Array.from({ length: n }, () => pool.getConnection()));
      try {
        return await Promise.all(
          conns.map(async (c) => {
            const [rows] = (await c.query('SELECT CONNECTION_ID() AS id')) as unknown as Rows<{ id: number }>;
            return Number(rows[0]!.id);
          }),
        );
      } finally {
        conns.forEach((c) => c.release());
      }
    }

    it('유휴 연결은 idleTimeout 뒤 실제로 닫힌다 (maxIdle < connectionLimit)', async () => {
      const pool = createPool(inject('testDatabaseUrl'), { connectionLimit: 4, maxIdle: 1, idleTimeout: 300 });
      try {
        const ids = await openConnections(pool, 3);
        expect(new Set(ids).size).toBe(3);
        expect(await aliveCount(ids)).toBe(3);
        // mysql2 정리 타이머는 1초 고정 주기로 돌고, idleTimeout은 "얼마나 쉬었으면 닫을지" 기준이다. 넉넉히 기다리며 확인
        expect(await waitFor(() => aliveCount(ids), (c) => c === 0, 5_000)).toBe(0);
        // 정리된 뒤에도 새 연결로 정상 동작 (세션 설정 포함)
        const [rows] = (await pool.query('SELECT @@collation_connection AS c')) as unknown as Rows<{ c: string }>;
        expect(rows[0]!.c).toBe(SESSION_COLLATION);
      } finally {
        await pool.end();
      }
    });

    it('대조군: maxIdle = connectionLimit이면 mysql2가 유휴 연결을 정리하지 않는다 → createPool은 이 설정을 거부한다 (B2-2·R1-2)', async () => {
      expect(() => createPool(inject('testDatabaseUrl'), { connectionLimit: 3, maxIdle: 3 })).toThrow('maxIdle');
      // mysql2 자체 동작 확인: 우리 래퍼 없이 같은 설정으로 만든 풀
      const pool = mysql.createPool({ uri: inject('testDatabaseUrl'), connectionLimit: 3, maxIdle: 3, idleTimeout: 300 });
      try {
        const ids = await openConnections(pool, 3);
        await sleep(1_200);
        expect(await aliveCount(ids)).toBe(3);
      } finally {
        await pool.end();
      }
    });

    it('대기열 상한을 넘으면 즉시 Queue limit reached. 로 거부한다', async () => {
      const pool = createPool(inject('testDatabaseUrl'), { connectionLimit: 1, queueLimit: 1 });
      try {
        const held = await pool.getConnection(); // 유일한 연결 점유
        const queued = pool.getConnection(); // 대기열 1개
        await expect(pool.getConnection()).rejects.toThrow('Queue limit reached.');
        held.release();
        (await queued).release(); // 대기하던 요청은 연결을 받는다
      } finally {
        await pool.end();
      }
    });

    it('여러 SQL 문을 한 번에 실행할 수 없다 (multipleStatements false)', async () => {
      const pool = createPool(inject('testDatabaseUrl'), { connectionLimit: 1 });
      try {
        const error = await pool.query('SELECT 1; SELECT 2').catch((e: unknown) => e);
        expect((error as { errno?: number }).errno).toBe(1064); // ER_PARSE_ERROR
      } finally {
        await pool.end();
      }
    });
  });

  describe('기동 시 접속 확인 (Q-7 fail fast)', () => {
    /** DbModule이 읽는 DATABASE_URL을 바꿔 AppModule을 만든다. 실패해야 정상 */
    async function compileAppWith(url: string): Promise<unknown> {
      vi.stubEnv('DATABASE_URL', url);
      try {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(testAppConfig())] }).compile();
        // 여기까지 오면 실패 — 만든 앱은 닫는다
        await moduleRef.close();
        return undefined;
      } catch (error) {
        return error;
      } finally {
        vi.unstubAllEnvs();
      }
    }

    it('DB가 없는 포트면 앱 생성이 실패한다 (DatabaseConnectionError, 메시지에 접속 정보 없음)', async () => {
      const url = new URL(inject('testDatabaseUrl'));
      url.hostname = '127.0.0.1'; // 원격 테스트 DB 설정이어도 로컬 닫힌 포트 → 즉시 ECONNREFUSED (agy 5)
      url.port = '1';
      url.password = 'secret-pw-e2e';
      const error = await compileAppWith(url.toString());
      expect(error).toBeInstanceOf(DatabaseConnectionError);
      expect(error).toMatchObject({ code: 'ECONNREFUSED' });
      const text = dump(error);
      expect(text).not.toContain('secret-pw-e2e');
      expect(text).not.toContain(url.hostname);
    });

    it('비밀번호가 틀리면 앱 생성이 실패한다 (errno 1045, 메시지에 사용자·비밀번호 없음)', async () => {
      const url = new URL(inject('testDatabaseUrl'));
      const user = decodeURIComponent(url.username);
      url.password = `wrong-${Date.now()}`;
      const error = await compileAppWith(url.toString());
      expect(error).toBeInstanceOf(DatabaseConnectionError);
      expect(error).toMatchObject({ errno: 1045 }); // ER_ACCESS_DENIED_ERROR
      const text = dump(error);
      expect(text).not.toContain(url.password);
      expect(text).not.toContain(`'${user}'`); // 서버 메시지 원문("Access denied for user '<user>'@...")이 없다
    });

    it('접속 URL 형식이 잘못되면 앱 생성이 실패하고, 오류 객체 전체에 비밀번호·호스트가 없다 (QA B2-1 재현값)', async () => {
      const error = await compileAppWith('mysql://academy:SECRETPW123@127.0.0.1:notaport/academy_test');
      expect((error as Error).message).toContain('DB 접속 URL 형식이 올바르지 않습니다');
      const text = dump(error);
      expect(text).not.toContain('SECRETPW123');
      expect(text).not.toContain('127.0.0.1');
      expect(text).not.toContain('ERR_INVALID_URL');
    });

    it('세션 설정이 실패해 기동 확인이 실패하면 실제 원인(errno 1298)이 오류에 드러난다 (agy 2)', async () => {
      const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      try {
        const error = await connectDatabase(inject('testDatabaseUrl'), { timeZone: 'No/Such_Zone' }).catch(
          (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(DatabaseConnectionError);
        expect(error).toMatchObject({ stage: 'SESSION_SETTINGS', errno: 1298, code: 'ER_UNKNOWN_TIME_ZONE' });
        expect(dump(error)).not.toContain('No/Such_Zone');
      } finally {
        errorLog.mockRestore();
      }
    });

    it('접속 정보가 맞으면 같은 방식으로 앱이 정상 생성된다 (대조군)', async () => {
      expect(await compileAppWith(inject('testDatabaseUrl'))).toBeUndefined();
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

      /**
       * 두 참가자가 모두 도착하면 풀리는 배리어 (agy 6: 시간 대기 대신 결정적 동기화).
       * 한쪽이 도착하지 못하면 영원히 기다리지 않도록 제한 시간 뒤 실패한다.
       */
      function createBarrier(parties: number, timeoutMs = 5_000) {
        let arrived = 0;
        let release!: () => void;
        const opened = new Promise<void>((resolve) => (release = resolve));
        return async () => {
          arrived++;
          if (arrived === parties) release();
          let timer: NodeJS.Timeout | undefined;
          const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('배리어 대기 시간 초과')), timeoutMs);
          });
          try {
            await Promise.race([opened, timeout]);
          } finally {
            clearTimeout(timer);
          }
        };
      }

      /**
       * 두 트랜잭션이 a→b, b→a 순서로 잠가 교착을 만든다. 첫 시도에서는 양쪽이 첫 행을 잠근 뒤 배리어에서 만나므로
       * 두 번째 잠금이 반드시 교차한다. 재시도 때는 배리어를 거치지 않아 교착이 나지 않는다.
       */
      const lockBoth = (
        first: number,
        second: number,
        attempts: { n: number },
        bothLockedFirst: () => Promise<void>,
        maxAttempts?: number,
      ) =>
        runInTransaction(
          db,
          async (tx) => {
            attempts.n++;
            await tx.execute(sql`SELECT id FROM ${sql.identifier(table)} WHERE id = ${first} FOR UPDATE`);
            if (attempts.n === 1) await bothLockedFirst();
            await tx.execute(sql`SELECT id FROM ${sql.identifier(table)} WHERE id = ${second} FOR UPDATE`);
            await tx.execute(sql`UPDATE ${sql.identifier(table)} SET v = v + 1 WHERE id = ${second}`);
            return attempts.n;
          },
          { maxAttempts, backoffMs: 10 },
        );

      it('교착에서 진 트랜잭션을 다시 실행해 둘 다 성공한다', async () => {
        const ca = { n: 0 };
        const cb = { n: 0 };
        const barrier = createBarrier(2);
        const results = await Promise.allSettled([lockBoth(1, 2, ca, barrier), lockBoth(2, 1, cb, barrier)]);
        expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
        expect(ca.n + cb.n).toBe(3); // 한쪽이 1번 재시도
      });

      it('재시도를 끄면(maxAttempts 1) 한쪽이 DrizzleQueryError(1213)로 실패한다', async () => {
        const barrier = createBarrier(2);
        const results = await Promise.allSettled([
          lockBoth(3, 4, { n: 0 }, barrier, 1),
          lockBoth(4, 3, { n: 0 }, barrier, 1),
        ]);
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(DrizzleQueryError);
        expect(getDbErrno(rejected[0]!.reason)).toBe(1213);
      });
    });
  });
});
