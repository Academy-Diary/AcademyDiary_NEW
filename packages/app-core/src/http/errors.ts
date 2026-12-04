/**
 * HTTP 오류 객체 (00-common 5장·6장, 0-5 계획 4장 "에러 객체").
 * - ApiError: 서버가 응답했지만 실패(4xx·5xx), 또는 성공 응답 본문이 예상과 다름
 * - NetworkError: 서버에 닿지 못함 → L-S7
 * - TimeoutError: 시간 초과 → L-S3a (요청 ID 없음)
 * 화면 분기는 항상 `code`로만 한다. 본문이 5.1 형식이 아니어도(HTML·빈 본문·필드 누락) 상태 코드로 기본 code를 채워
 * 화면이 깨지지 않게 한다.
 */
import {
  ACADEMY_STATE_ERROR_CODES,
  ErrorCode,
  FieldErrorSchema,
  type AcademyStateErrorCode,
  type FieldError,
} from '@academy/shared';

/** 서버가 보낸 code. 프론트가 아직 모르는 기능 코드도 올 수 있으므로 문자열을 허용한다 */
export type ApiErrorCode = ErrorCode | (string & {});

/** 서버 기본 문구가 없을 때 쓰는 문구 (00-common 5.3 기본 message) */
const DEFAULT_MESSAGES: Partial<Record<ErrorCode, string>> = {
  VALIDATION_FAILED: '입력 내용을 확인해 주세요.',
  BAD_REQUEST: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
  AUTH_REQUIRED: '로그인이 필요해요.',
  AUTH_TOKEN_EXPIRED: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  AUTH_TOKEN_INVALID: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  AUTH_SESSION_REVOKED: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  AUTH_REFRESH_INVALID: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  AUTH_REFRESH_REUSED: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  FORBIDDEN: '이 화면을 볼 수 있는 권한이 없어요.',
  CSRF_REJECTED: '요청을 처리하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.',
  NOT_FOUND: '찾을 수 없는 항목이에요.',
  STATE_CONFLICT: '이미 처리되었거나 상태가 바뀌었어요. 새로고침 후 다시 시도해 주세요.',
  PAYLOAD_TOO_LARGE: '파일이 너무 커요.',
  RATE_LIMITED: '요청이 많아 잠시 막혔어요. 잠시 후 다시 시도해 주세요.',
  INTERNAL_ERROR: '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
  UPSTREAM_ERROR: '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
  SERVICE_UNAVAILABLE: '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
};

const GENERIC_MESSAGE = DEFAULT_MESSAGES.INTERNAL_ERROR!;

/** 본문에 code가 없을 때 상태 코드로 정하는 기본 code (00-common 5.2) */
export function defaultCodeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ErrorCode.BAD_REQUEST;
    case 401:
      return ErrorCode.AUTH_REQUIRED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 409:
      return ErrorCode.STATE_CONFLICT;
    case 413:
      return ErrorCode.PAYLOAD_TOO_LARGE;
    case 429:
      return ErrorCode.RATE_LIMITED;
    case 502:
      return ErrorCode.UPSTREAM_ERROR;
    case 503:
      return ErrorCode.SERVICE_UNAVAILABLE;
    default:
      return status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.BAD_REQUEST;
  }
}

export function defaultMessageForCode(code: string): string {
  return DEFAULT_MESSAGES[code as ErrorCode] ?? GENERIC_MESSAGE;
}

export interface ApiErrorInit {
  status: number;
  code: ApiErrorCode;
  message: string;
  requestId: string | null;
  fieldErrors?: FieldError[];
  details?: Record<string, unknown>;
  /** 성공 상태인데 본문이 예상과 달라 만든 오류 (L-S3a, 요청 ID 표시 안 함) */
  invalidResponse?: boolean;
  /** 429 `Retry-After`(초). 없거나 읽을 수 없으면 null (01-auth 6.1) */
  retryAfterSeconds?: number | null;
  cause?: unknown;
}

export class ApiError extends Error {
  override readonly name = 'ApiError';
  /** 실제 HTTP 상태 (본문의 status가 아니라 응답 상태) */
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly requestId: string | null;
  readonly fieldErrors: FieldError[];
  readonly details: Record<string, unknown> | null;
  readonly invalidResponse: boolean;
  /** 429 남은 시간(초) — 안내 문장은 `rateLimitMessage` (화면 7.2) */
  readonly retryAfterSeconds: number | null;

  constructor(init: ApiErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.fieldErrors = init.fieldErrors ?? [];
    this.details = init.details ?? null;
    this.invalidResponse = init.invalidResponse ?? false;
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }

  /** 5xx 서버 오류 — 요청 ID를 보여줄 수 있는 경우 (design-system 7.15.1) */
  get isServerError(): boolean {
    return this.status >= 500;
  }
}

/** 서버에 닿지 못함(오프라인·DNS·연결 거부) → L-S7 */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';
  constructor(cause?: unknown) {
    super('인터넷에 연결되어 있지 않아요', cause === undefined ? undefined : { cause });
  }
}

/** 요청 시간 초과 → L-S3a (요청 ID 없음) */
export class TimeoutError extends Error {
  override readonly name = 'TimeoutError';
  constructor(cause?: unknown) {
    super('요청 시간이 초과됐어요', cause === undefined ? undefined : { cause });
  }
}

/**
 * 재발급이 403으로 거부됨 (CSRF_REJECTED 등 — design-system 7.15.2).
 * ApiError가 아니므로 L-S4(권한 없음)로 가지 않고, 요청 ID도 보이지 않는다(콘텐츠 영역은 L-S3a).
 * 사용 중 거부는 클라이언트가 `onRefreshRejected`로 알린다(앱: 콘텐츠 영역 맨 위 배너 — 01-auth 화면 2.8).
 */
export class RefreshRejectedError extends Error {
  override readonly name = 'RefreshRejectedError';
  readonly apiError: ApiError;
  constructor(apiError: ApiError) {
    super(apiError.message, { cause: apiError });
    this.apiError = apiError;
  }
}

/**
 * 재발급 응답의 활성 학원이 보낸 학원과 달라 원요청을 **다시 보내지 않고** 끝냄 (QA F1 Z-2, 사용자 결정 2026-12-03).
 * 보던 학원이 아닌 학원에 변경 요청이 반영되지 않게 한다. 화면은 같은 순간 `onActiveAcademyChanged`(세션 재조회 → 진입 판정)로 바뀐다.
 * ApiError가 아니므로 L-S4로 가지 않고, 요청 ID가 없으며, 자동 재시도 대상도 아니다. 화면 표시는 W3에서 designer 확인.
 */
export class ActiveAcademyChangedError extends Error {
  override readonly name = 'ActiveAcademyChangedError';
  /** 재발급이 돌려준 새 활성 학원 (null 가능) */
  readonly activeAcademyId: number | null;
  constructor(activeAcademyId: number | null) {
    super('활성 학원이 바뀌어 요청을 보내지 않았어요');
    this.activeAcademyId = activeAcademyId;
  }
}

/**
 * `Retry-After` 헤더 → 초. 01-auth 6.1은 정수 초(올림)만 보낸다 → 0 이상 정수만 읽고, 날짜 형식·소수·음수·빈 값은 null.
 */
export function parseRetryAfter(value: string | null | undefined): number | null {
  const text = value?.trim() ?? '';
  if (!/^\d+$/.test(text)) return null;
  const seconds = Number(text);
  return Number.isSafeInteger(seconds) ? seconds : null;
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 실패 응답 → ApiError. 본문 형식이 달라도 throw하지 않는다.
 * - code: 본문 code가 UPPER_SNAKE 문자열이면 그대로(모르는 기능 코드 포함), 아니면 상태 코드 기본값
 * - message: 본문 message(비어 있지 않은 문자열)가 있으면 그것, 아니면 code 기본 문구
 * - requestId: 본문 → 응답 헤더 `X-Request-Id` 순 (7.15.1 🔧)
 * - fieldErrors: 형식이 맞는 항목만 (최대 50개 — 00-common 5.1)
 * - retryAfterSeconds: 응답 헤더 `Retry-After`(`parseRetryAfter`)
 */
export function apiErrorFromResponse(
  status: number,
  body: unknown,
  headerRequestId: string | null,
  retryAfterHeader: string | null = null,
): ApiError {
  const record = isRecord(body) ? body : {};
  const code =
    typeof record.code === 'string' && CODE_PATTERN.test(record.code)
      ? record.code
      : defaultCodeForStatus(status);
  const message =
    typeof record.message === 'string' && record.message.trim() !== ''
      ? record.message
      : defaultMessageForCode(code);
  const bodyRequestId =
    typeof record.requestId === 'string' && record.requestId.trim() !== ''
      ? record.requestId
      : null;
  const fieldErrors = Array.isArray(record.fieldErrors)
    ? record.fieldErrors.slice(0, 50).flatMap((item) => {
        const parsed = FieldErrorSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      })
    : [];
  const details = isRecord(record.details) ? record.details : undefined;
  return new ApiError({
    status,
    code,
    message,
    requestId: bodyRequestId ?? headerRequestId,
    fieldErrors,
    details,
    retryAfterSeconds: parseRetryAfter(retryAfterHeader),
  });
}

/** 학원·소속·계정 상태 때문에 막힌 403인지 → 세션 재조회 후 전체 화면 (00-common 6장) */
export function isAcademyStateError(
  error: unknown,
): error is ApiError & { code: AcademyStateErrorCode } {
  return (
    isApiError(error) &&
    error.status === 403 &&
    (ACADEMY_STATE_ERROR_CODES as readonly string[]).includes(error.code)
  );
}

/** 역할상 권한 없음 → L-S4 */
export function isForbiddenError(error: unknown): boolean {
  return isApiError(error) && error.status === 403 && error.code === ErrorCode.FORBIDDEN;
}

/** 찾을 수 없음 → L-S3b */
export function isNotFoundError(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

/**
 * 자동 재시도 대상: 5xx·시간 초과만 (4xx는 재시도하지 않음 — frontend-stack 3.3, 00-common 6장).
 * 성공 응답의 본문 오류(invalidResponse)는 다시 받아도 같으므로 제외한다.
 */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  return isApiError(error) && error.status >= 500 && !error.invalidResponse;
}

/** 요청 ID 표시 여부·값 (design-system 7.15.1): 5xx이고 요청 ID를 알 때만 */
export function displayRequestId(error: unknown): string | null {
  if (!isApiError(error) || !error.isServerError || error.invalidResponse) return null;
  return error.requestId;
}
