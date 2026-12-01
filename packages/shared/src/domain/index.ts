/**
 * 도메인 상수 진입점 (`@academy/shared/domain`).
 * DB 스키마(drizzle-kit이 CJS로 읽음)는 이 진입점만 import한다 → 여기서 다시 내보내는 파일은 zod를 import하지 않는다.
 */
export * from './role.js';
export * from './attendance.js';
export * from './account.js';
export * from './academy.js';
