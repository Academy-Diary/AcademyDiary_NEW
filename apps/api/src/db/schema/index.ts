/**
 * Drizzle 스키마 진입점 (drizzle.config.ts의 `schema`가 가리킨다).
 * 스키마·마이그레이션은 DBA 소유. 변경은 docs/dba/changes/ 제안서 → PM → 사용자 승인 후 반영.
 *
 * - Phase별 테이블은 승인된 제안서에 따라 이 폴더에 추가하고 여기서 다시 내보낸다 (예: `export * from './account.js';`).
 * - 현재는 테이블이 없다 (Drizzle 확정 후 PoC 스키마 정리, 2026-12-01. PoC 스키마는 `poc/drizzle-archive` 브랜치에 보관).
 * - `db.query`(관계형 쿼리 API) 사용 금지 → relations() 정의를 두지 않는다.
 * - ENUM 값의 단일 기준은 `@academy/shared`다. 스키마는 shared 상수를 가져다 쓰고, 값은 끝에 추가만 한다.
 */
export {};
