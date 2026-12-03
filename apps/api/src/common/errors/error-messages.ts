/**
 * 에러 코드 → HTTP 상태·기본 문구 (00-common 5.3). 문구는 서버 기본값이고, 프론트는 code별 문구로 덮어쓸 수 있다.
 * `satisfies Record<ErrorCode, …>`: shared에 코드가 추가되면 여기 누락이 컴파일 오류가 된다.
 * 멱등 키 2개·재발급 동시 요청의 문구는 designer 01-auth 7.1 확정안(01-auth 10장, 00-common 5.3 C14).
 */
import { ErrorCode } from '@academy/shared';

export interface ErrorDefinition {
  status: number;
  message: string;
}

const SESSION_EXPIRED = '로그인이 만료됐어요. 다시 로그인해 주세요.';
const TEMPORARY_FAILURE = '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
const STATE_CHANGED = '이미 처리되었거나 상태가 바뀌었어요. 새로고침 후 다시 시도해 주세요.';

export const ERROR_DEFINITIONS = {
  VALIDATION_FAILED: { status: 400, message: '입력 내용을 확인해 주세요.' },
  BAD_REQUEST: { status: 400, message: '요청을 처리하지 못했어요. 다시 시도해 주세요.' },
  AUTH_REQUIRED: { status: 401, message: '로그인이 필요해요.' },
  AUTH_TOKEN_EXPIRED: { status: 401, message: SESSION_EXPIRED },
  AUTH_TOKEN_INVALID: { status: 401, message: SESSION_EXPIRED },
  AUTH_SESSION_REVOKED: { status: 401, message: SESSION_EXPIRED },
  AUTH_INVALID_CREDENTIALS: { status: 401, message: '아이디 또는 비밀번호가 맞지 않아요. 다시 확인해 주세요.' },
  AUTH_REFRESH_INVALID: { status: 401, message: SESSION_EXPIRED },
  AUTH_REFRESH_REUSED: { status: 401, message: SESSION_EXPIRED },
  AUTH_REFRESH_CONCURRENT: { status: 409, message: '잠시 후 다시 시도해 주세요.' },
  FORBIDDEN: { status: 403, message: '이 화면을 볼 수 있는 권한이 없어요.' },
  CSRF_REJECTED: { status: 403, message: '요청을 처리하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.' },
  ACADEMY_NOT_SELECTED: { status: 403, message: '이용할 학원을 선택해 주세요.' },
  ACADEMY_PENDING: { status: 403, message: '학원 등록을 검토하고 있어요.' },
  ACADEMY_REJECTED: { status: 403, message: '학원 등록이 반려됐어요.' },
  ACADEMY_SUSPENDED: { status: 403, message: '이용이 정지된 학원이에요.' },
  MEMBERSHIP_PENDING: { status: 403, message: '원장님의 승인을 기다리고 있어요.' },
  MEMBERSHIP_REJECTED: { status: 403, message: '가입 신청이 반려됐어요.' },
  MEMBERSHIP_INACTIVE: { status: 403, message: '이 학원을 더 이상 이용할 수 없어요.' },
  CONSENT_PENDING: { status: 403, message: '보호자 동의를 기다리고 있어요.' },
  NOT_FOUND: { status: 404, message: '찾을 수 없는 항목이에요.' },
  ACADEMY_NOT_SELECTABLE: { status: 409, message: '지금은 이 학원으로 전환할 수 없어요.' },
  STATE_CONFLICT: { status: 409, message: STATE_CHANGED },
  IDEMPOTENCY_KEY_REUSED: {
    status: 409,
    message: '이미 처리된 요청이 있어요. 새로고침해서 결과를 확인한 뒤 다시 시도해 주세요.',
  },
  IDEMPOTENCY_IN_PROGRESS: {
    status: 409,
    message: '요청을 처리하고 있어요. 잠시 뒤 새로고침해서 결과를 확인해 주세요.',
  },
  PAYLOAD_TOO_LARGE: { status: 413, message: '파일이 너무 커요.' },
  RATE_LIMITED: { status: 429, message: '요청이 많아 잠시 막혔어요. 잠시 후 다시 시도해 주세요.' },
  INTERNAL_ERROR: { status: 500, message: TEMPORARY_FAILURE },
  UPSTREAM_ERROR: { status: 502, message: TEMPORARY_FAILURE },
  SERVICE_UNAVAILABLE: { status: 503, message: TEMPORARY_FAILURE },
} as const satisfies Record<ErrorCode, ErrorDefinition>;

/**
 * 우리 코드가 아닌 HttpException(Nest 내장·body-parser 등)의 상태 → 공통 코드.
 * 표에 없는 4xx는 400 `BAD_REQUEST`로, 표에 없는 5xx는 500 `INTERNAL_ERROR`로 맞춘다(status와 code가 항상 5.3 표와 일치하도록).
 */
export const HTTP_STATUS_ERROR_CODES: Readonly<Record<number, ErrorCode>> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.AUTH_REQUIRED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.STATE_CONFLICT,
  413: ErrorCode.PAYLOAD_TOO_LARGE,
  429: ErrorCode.RATE_LIMITED,
  500: ErrorCode.INTERNAL_ERROR,
  502: ErrorCode.UPSTREAM_ERROR,
  503: ErrorCode.SERVICE_UNAVAILABLE,
};

export function errorCodeForHttpStatus(status: number): ErrorCode {
  return HTTP_STATUS_ERROR_CODES[status] ?? (status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.BAD_REQUEST);
}
