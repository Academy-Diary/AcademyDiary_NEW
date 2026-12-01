/**
 * 스키마 공통 컬럼·사용자 정의 타입.
 *
 * 규칙 (docs/dba/changes/2026-11-30-orm-review.md 조건 C1~C7, 2026-11-30-poc-drizzle.md §9 — 승인됨)
 * - PK·FK: 부호 있는 BIGINT, JS에서는 number (`mode: 'number'`). `serial()` 금지.
 * - DATETIME = UTC (Drizzle `mode: 'date'`), DATE·TIME = 한국 시간 값 그대로 (`mode: 'string'`).
 * - 대소문자를 구분해야 하는 토큰류 컬럼은 `utf8mb4_bin` (Drizzle 0.45 컬럼에 콜레이션 옵션이 없어 customType).
 * - JSON은 DDL에서 `JSON`으로 선언(MariaDB가 `json_valid` CHECK 자동 추가). 드라이버가 파싱하든 안 하든 같은 결과가 나오도록 방어형 변환.
 * - 제약 이름은 명시한다: `fk_`/`uq_`/`ix_`/`ck_` (FK에 따로 인덱스를 두지 않으면 MariaDB가 FK 이름으로 인덱스를 자동 생성 — 허용)
 */
import { sql } from 'drizzle-orm';
import { bigint, customType, datetime } from 'drizzle-orm/mysql-core';

/** BIGINT AUTO_INCREMENT PK */
export const idPk = () => bigint('id', { mode: 'number' }).autoincrement().primaryKey();

/** BIGINT 참조 컬럼 (FK는 테이블 설정의 foreignKey()로 이름을 붙여 선언) */
export const bigintRef = (name: string) => bigint(name, { mode: 'number' });

/** UTC 시점 컬럼 */
export const utcDatetime = (name: string) => datetime(name, { mode: 'date' });

/** created_at: DB 기본값 CURRENT_TIMESTAMP (세션 time_zone=+00:00 전제 → UTC) */
export const createdAt = () =>
  datetime('created_at', { mode: 'date' }).notNull().default(sql`CURRENT_TIMESTAMP`);

/**
 * updated_at.
 * Drizzle 0.45 MySQL `datetime`에는 `onUpdateNow()`가 없다(timestamp 전용) → DDL의 `ON UPDATE CURRENT_TIMESTAMP` 불가.
 * 대신 Drizzle UPDATE 문에 `updated_at = CURRENT_TIMESTAMP`를 자동으로 넣는다(DB 시계 = UTC, created_at과 같은 기준).
 * 주의: Drizzle을 거치지 않는 raw SQL UPDATE는 갱신되지 않는다.
 */
export const updatedAt = () =>
  datetime('updated_at', { mode: 'date' })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`)
    .$onUpdate(() => sql`CURRENT_TIMESTAMP`);

/** 대소문자 구분 문자열 (토큰·외부 키). DDL: `varchar(n) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin` */
export const binVarchar = customType<{
  data: string;
  driverData: string;
  config: { length: number };
  configRequired: true;
}>({
  dataType(config) {
    return `varchar(${config.length}) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`;
  },
});

/**
 * JSON 컬럼. 사용: `jsonColumn<MyType>()('data')`.
 * mysql2 3.24.6 + MariaDB 11.8은 JSON을 객체로 파싱해 돌려준다(PoC D4 실측). 드라이버·설정이 바뀌어 문자열로 와도 파싱한다.
 */
export const jsonColumn = <T>() =>
  customType<{ data: T; driverData: string }>({
    dataType() {
      return 'json';
    },
    toDriver(value) {
      return JSON.stringify(value);
    },
    fromDriver(value) {
      return (typeof value === 'string' ? JSON.parse(value) : value) as T;
    },
  });
