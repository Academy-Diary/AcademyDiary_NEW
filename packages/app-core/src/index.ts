// @academy/app-core — web·mobile-web 공용 클라이언트 코드 (0-5 Q5)
export {
  createApiClient,
  DEFAULT_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  normalizePath,
  REFRESH_CONCURRENT_RETRY_MS,
  REFRESH_LOCK_NAME,
  type ApiClient,
  type ApiClientConfig,
  type HttpMethod,
  type QueryValue,
  type RequestOptions,
  type SessionExpiredInfo,
  type StartResult,
} from './http/client.js';
export {
  ActiveAcademyChangedError,
  ApiError,
  NetworkError,
  RefreshRejectedError,
  TimeoutError,
  apiErrorFromResponse,
  defaultCodeForStatus,
  defaultMessageForCode,
  displayRequestId,
  isAcademyStateError,
  isApiError,
  isForbiddenError,
  isNotFoundError,
  isRetryableError,
  parseRetryAfter,
  type ApiErrorCode,
  type ApiErrorInit,
} from './http/errors.js';
export { createLockRunner, noLockRunner, type LockRunner } from './http/web-locks.js';
export {
  activeRole,
  canEnterAcademy,
  canEnterMobileAcademy,
  canEnterWebAcademy,
  fetchSession,
  isAdmin,
  isMobileRole,
  isWebRole,
  mobileMemberships,
  SESSION_PATH,
  sessionQueryOptions,
  webMemberships,
} from './auth/session.js';
export {
  login,
  LOGIN_PATH,
  logout,
  LOGOUT_PATH,
  switchAcademy,
  SWITCH_ACADEMY_PATH,
  type LoginInput,
} from './auth/actions.js';
export {
  LOGIN_RATE_LIMIT_HINT,
  rateLimitMessage,
  rateLimitScreenDescription,
  retryAfterSentence,
  type RateLimitContext,
} from './auth/rate-limit.js';
export { createTokenStore, type TokenStore } from './auth/token-store.js';
export {
  bodyTransport,
  cookieTransport,
  type RefreshTokenStorage,
  type RefreshTransportConfig,
  type SignOutMarker,
} from './auth/transport.js';
export { queryKeys } from './query/keys.js';
export { createAppQueryClient, QUERY_RETRY_COUNT, shouldRetryQuery } from './query/query-client.js';
export { RECONNECTED_BANNER_MS, useOnlineStatus } from './query/online.js';
export { cursorListQueryOptions, type CursorListOptions } from './query/pagination.js';
export {
  formatDate,
  formatDateTime,
  formatMonthDay,
  formatRelative,
  formatTime,
  todayKst,
} from './format/datetime.js';
export { resolveEntry, type Entry, type EntryStatusScreen } from './auth/entry.js';
export {
  academyBadge,
  academyOptions,
  canChooseOtherAcademy,
  unselectableReason,
  type AcademyBadge,
  type AcademyBadgeTone,
  type AcademyOption,
} from './auth/academy-options.js';
export { withDirectionParticle, withObjectParticle, withTopicParticle } from './format/josa.js';
