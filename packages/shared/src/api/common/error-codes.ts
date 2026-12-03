/**
 * 에러 코드 (docs/backend/api/00-common.md 5.3·5.4).
 * - 에러 응답의 `code`는 이 상수에 등록된 값만 쓴다. 화면 분기는 `code`로만 한다.
 * - 기능별 코드는 각 기능 명세가 승인되면 여기에 추가한다.
 * - 화면 문구는 두지 않는다(서버 기본 문구는 api, 화면별 문구는 프론트 소유).
 */
export const ErrorCode = {
  // 400
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  BAD_REQUEST: 'BAD_REQUEST',
  // 401
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  AUTH_TOKEN_EXPIRED: 'AUTH_TOKEN_EXPIRED',
  AUTH_TOKEN_INVALID: 'AUTH_TOKEN_INVALID',
  AUTH_SESSION_REVOKED: 'AUTH_SESSION_REVOKED',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_REFRESH_INVALID: 'AUTH_REFRESH_INVALID',
  AUTH_REFRESH_REUSED: 'AUTH_REFRESH_REUSED',
  // 409 (재발급 동시 요청 — 프론트는 잠깐 뒤 1회 재시도)
  AUTH_REFRESH_CONCURRENT: 'AUTH_REFRESH_CONCURRENT',
  // 403
  FORBIDDEN: 'FORBIDDEN',
  /** 다른 출처의 상태 변경 요청 거부 (0-5 계획 Q4) */
  CSRF_REJECTED: 'CSRF_REJECTED',
  ACADEMY_NOT_SELECTED: 'ACADEMY_NOT_SELECTED',
  ACADEMY_PENDING: 'ACADEMY_PENDING',
  ACADEMY_REJECTED: 'ACADEMY_REJECTED',
  ACADEMY_SUSPENDED: 'ACADEMY_SUSPENDED',
  MEMBERSHIP_PENDING: 'MEMBERSHIP_PENDING',
  MEMBERSHIP_REJECTED: 'MEMBERSHIP_REJECTED',
  MEMBERSHIP_INACTIVE: 'MEMBERSHIP_INACTIVE',
  CONSENT_PENDING: 'CONSENT_PENDING',
  // 404
  NOT_FOUND: 'NOT_FOUND',
  // 409
  /** 학원 전환 대상이 목록에 있지만 선택할 수 없음(`selectable = false`, 01-auth 3.3). 2026-12-03 추가 */
  ACADEMY_NOT_SELECTABLE: 'ACADEMY_NOT_SELECTABLE',
  STATE_CONFLICT: 'STATE_CONFLICT',
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  IDEMPOTENCY_IN_PROGRESS: 'IDEMPOTENCY_IN_PROGRESS',
  // 413
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  // 429
  RATE_LIMITED: 'RATE_LIMITED',
  // 5xx
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  UPSTREAM_ERROR: 'UPSTREAM_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * 학원·소속·계정 상태 때문에 막힌 403 코드 — 프론트는 세션 상태를 다시 조회해 전체 화면을 고른다(00-common 6장).
 * 배열 순서 = 여러 상태가 겹칠 때의 우선순위(00-common 5.3).
 */
export const ACADEMY_STATE_ERROR_CODES = [
  ErrorCode.CONSENT_PENDING,
  ErrorCode.ACADEMY_NOT_SELECTED,
  ErrorCode.MEMBERSHIP_INACTIVE,
  ErrorCode.ACADEMY_SUSPENDED,
  ErrorCode.ACADEMY_REJECTED,
  ErrorCode.ACADEMY_PENDING,
  ErrorCode.MEMBERSHIP_REJECTED,
  ErrorCode.MEMBERSHIP_PENDING,
] as const satisfies readonly ErrorCode[];
/** 학원·소속·계정 상태 403 코드 (8개) */
export type AcademyStateErrorCode = (typeof ACADEMY_STATE_ERROR_CODES)[number];

/** 입력 칸별 에러 코드 (`fieldErrors[].code`, 00-common 5.4) */
export const FieldErrorCode = {
  REQUIRED: 'REQUIRED',
  INVALID_TYPE: 'INVALID_TYPE',
  INVALID_FORMAT: 'INVALID_FORMAT',
  TOO_SHORT: 'TOO_SHORT',
  TOO_LONG: 'TOO_LONG',
  OUT_OF_RANGE: 'OUT_OF_RANGE',
  DUPLICATE: 'DUPLICATE',
  INVALID: 'INVALID',
} as const;
export type FieldErrorCode = (typeof FieldErrorCode)[keyof typeof FieldErrorCode];
