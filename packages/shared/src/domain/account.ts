/**
 * 계정·로그인 세션 관련 ENUM.
 * 값·순서는 DB ENUM DDL과 같다(docs/dba/changes/2026-12-01-phase1-initial-schema.md 8장).
 * 값은 **끝에만 추가**한다. 삭제·순서 변경 금지. 이 폴더(`domain/`)는 zod를 import하지 않는다(drizzle-kit이 CJS로 읽음).
 */

/** 계정 상태 (`user.status`) */
export const UserStatus = {
  /** 만 14세 미만 학생 — 보호자 동의 대기 */
  PENDING_CONSENT: 'PENDING_CONSENT',
  ACTIVE: 'ACTIVE',
  WITHDRAWN: 'WITHDRAWN',
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

/** 로그인한 제품 (`auth_session.product`, 로그인 요청 `product`). WEB = 원장·강사 소속, MOBILE = 학부모·학생 소속 */
export const AuthProduct = {
  WEB: 'WEB',
  MOBILE: 'MOBILE',
} as const;
export type AuthProduct = (typeof AuthProduct)[keyof typeof AuthProduct];

/** refresh 토큰 전달 방식 (`auth_session.refresh_transport`). 웹 = 쿠키, 모바일 셸 = 본문 */
export const RefreshTransport = {
  COOKIE: 'COOKIE',
  BODY: 'BODY',
} as const;
export type RefreshTransport = (typeof RefreshTransport)[keyof typeof RefreshTransport];

/** 로그인 세션 폐기 사유 (`auth_session.revoke_reason`) */
export const SessionRevokeReason = {
  LOGOUT: 'LOGOUT',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_RESET: 'PASSWORD_RESET',
  PASSWORD_RESET_BY_CHIEF: 'PASSWORD_RESET_BY_CHIEF',
  PASSWORD_RESET_BY_PARENT: 'PASSWORD_RESET_BY_PARENT',
  REFRESH_REUSED: 'REFRESH_REUSED',
  WITHDRAWN: 'WITHDRAWN',
} as const;
export type SessionRevokeReason = (typeof SessionRevokeReason)[keyof typeof SessionRevokeReason];
