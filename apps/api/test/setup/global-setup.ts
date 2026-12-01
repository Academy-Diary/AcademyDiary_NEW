/**
 * e2e Vitest globalSetup: 테스트 DB에 마이그레이션을 적용한다(이미 적용됐으면 no-op).
 * - 마이그레이션 생성은 DBA만 한다. 여기서는 apps/api/drizzle의 파일을 적용만 한다.
 * - 마이그레이션 폴더(또는 meta/_journal.json)가 없거나 항목이 0개면 migrate()를 건너뛴다
 *   (drizzle-orm migrate()는 journal이 없으면 예외).
 * - 업무 테이블은 DROP하지 않는다. 예외: 이전 실행이 강제 종료돼 남은 교착 probe 테이블
 *   (`DEADLOCK_PROBE_TABLE_PREFIX` + `<pid>_<시각>` 형식, test/db.e2e-spec.ts가 만든 것)만 지운다.
 * - 이 모든 작업은 `resolveTestDatabaseUrl()`의 안전장치(<이름>_test + 로컬 호스트)를 통과한 연결에서만 한다.
 */
import { sql } from 'drizzle-orm';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import mysql from 'mysql2/promise';
import type { TestProject } from 'vitest/node';

import { SESSION_TIME_ZONE } from '../../src/db/database.js';
import {
  countJournalEntries,
  deadlockProbeLikePattern,
  isDeadlockProbeTable,
  LIKE_ESCAPE_CHAR,
  MIGRATIONS_FOLDER,
  MIGRATIONS_TABLE,
  resolveTestDatabaseUrl,
} from './test-database-url.js';

declare module 'vitest' {
  export interface ProvidedContext {
    testDatabaseUrl: string;
    /** 마이그레이션 폴더의 journal 항목 수 (없으면 0) */
    migrationsInFolder: number;
    /** globalSetup 적용 후 DB의 마이그레이션 이력 건수 */
    migrationsApplied: number;
  }
}

/** DB의 마이그레이션 이력 건수 (이력 테이블이 없으면 0) */
export async function countAppliedMigrations(db: MySql2Database): Promise<number> {
  const [rows] = (await db.execute(
    sql`SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ${MIGRATIONS_TABLE}`,
  )) as unknown as [{ c: number }[]];
  if (Number(rows[0]?.c) === 0) return 0;
  const [hist] = (await db.execute(sql`SELECT COUNT(*) AS c FROM ${sql.identifier(MIGRATIONS_TABLE)}`)) as unknown as [
    { c: number }[],
  ];
  return Number(hist[0]?.c);
}

/**
 * 이전 실행이 강제 종료돼 남은 교착 probe 테이블을 지운다. 지운 테이블 이름 목록을 돌려준다.
 * - 현재 DB(DATABASE())의 BASE TABLE 중 접두사 LIKE(`_` 이스케이프)로 찾고, 이름 형식을 정규식으로 한 번 더 확인한다.
 * - 같은 DB에서 다른 e2e 실행이 동시에 돌고 있으면 그 실행의 probe도 지울 수 있다 (e2e는 직렬 실행 전제).
 */
export async function dropLeftoverDeadlockProbes(db: MySql2Database): Promise<string[]> {
  const [rows] = (await db.execute(
    sql`SELECT table_name AS name FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
          AND table_name LIKE ${deadlockProbeLikePattern()} ESCAPE ${LIKE_ESCAPE_CHAR}`,
  )) as unknown as [{ name: string }[]];
  const targets = rows.map((r) => r.name).filter(isDeadlockProbeTable);
  for (const name of targets) {
    await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(name)}`);
  }
  return targets;
}

export default async function setup(project: TestProject) {
  const url = resolveTestDatabaseUrl();
  const dbName = new URL(url).pathname.slice(1);
  const inFolder = countJournalEntries(MIGRATIONS_FOLDER);
  const connection = await mysql.createConnection({ uri: url, timezone: 'Z' });
  try {
    await connection.query('SET time_zone = ?', [SESSION_TIME_ZONE]);
    const db = drizzle({ client: connection });
    // 안전장치를 통과한 URL의 DB에 실제로 접속했는지 한 번 더 확인한 뒤에만 정리한다
    const [current] = (await db.execute(sql`SELECT DATABASE() AS db`)) as unknown as [{ db: string | null }[]];
    if (current[0]?.db !== dbName || !dbName.endsWith('_test')) {
      throw new Error(`[globalSetup] 접속한 DB가 테스트 DB가 아닙니다 (현재: ${current[0]?.db ?? '(없음)'})`);
    }
    const dropped = await dropLeftoverDeadlockProbes(db);
    console.log(`[globalSetup] ${dbName} 남은 교착 probe 테이블 ${dropped.length}개 삭제`);
    const before = await countAppliedMigrations(db);
    if (inFolder > 0) {
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER, migrationsTable: MIGRATIONS_TABLE });
    }
    const after = await countAppliedMigrations(db);
    console.log(
      inFolder > 0
        ? `[globalSetup] ${dbName} 마이그레이션 이력 ${before}건 → ${after}건 (폴더 ${inFolder}건)`
        : `[globalSetup] ${dbName} 적용할 마이그레이션 없음 → migrate 건너뜀 (이력 ${after}건)`,
    );
    project.provide('testDatabaseUrl', url);
    project.provide('migrationsInFolder', inFolder);
    project.provide('migrationsApplied', after);
  } finally {
    await connection.end();
  }
}
