/**
 * e2e Vitest globalSetup: 테스트 DB에 마이그레이션을 적용한다(이미 적용됐으면 no-op).
 * - 마이그레이션 생성은 DBA만 한다. 여기서는 apps/api/drizzle의 파일을 적용만 한다.
 * - 마이그레이션 폴더(또는 meta/_journal.json)가 없거나 항목이 0개면 migrate()를 건너뛴다
 *   (drizzle-orm migrate()는 journal이 없으면 예외).
 * - 테이블을 DROP하지 않는다.
 */
import { sql } from 'drizzle-orm';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import mysql from 'mysql2/promise';
import type { TestProject } from 'vitest/node';

import { SESSION_TIME_ZONE } from '../../src/db/database.js';
import { countJournalEntries, MIGRATIONS_FOLDER, MIGRATIONS_TABLE, resolveTestDatabaseUrl } from './test-database-url.js';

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

export default async function setup(project: TestProject) {
  const url = resolveTestDatabaseUrl();
  const dbName = new URL(url).pathname.slice(1);
  const inFolder = countJournalEntries(MIGRATIONS_FOLDER);
  const connection = await mysql.createConnection({ uri: url, timezone: 'Z' });
  try {
    await connection.query('SET time_zone = ?', [SESSION_TIME_ZONE]);
    const db = drizzle({ client: connection });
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
