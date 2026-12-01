/**
 * 세션 상태 (00-common 7.6) — 프론트의 전체 화면 분기 단일 기준.
 * 서버가 계산해 `GET /api/v1/auth/session`의 `state`로 준다. 위에서부터 우선순위 순.
 * 세션 응답 전체(`SessionResponse`)는 Phase 1-1 명세에서 확정한다.
 */
export const SessionState = {
  /** 보호자 동의 대기 → L-S5c */
  CONSENT_PENDING: 'CONSENT_PENDING',
  /** 활성 학원 없음 → L-S9 (운영자는 운영자 영역) */
  NO_ACADEMY: 'NO_ACADEMY',
  /** 학원 정지 → L-S6c */
  ACADEMY_SUSPENDED: 'ACADEMY_SUSPENDED',
  /** 학원 반려 → L-S6a */
  ACADEMY_REJECTED: 'ACADEMY_REJECTED',
  /** 학원 승인 대기 → L-S5a */
  ACADEMY_PENDING: 'ACADEMY_PENDING',
  /** 소속 반려 → L-S6b */
  MEMBERSHIP_REJECTED: 'MEMBERSHIP_REJECTED',
  /** 소속 승인 대기 → L-S5b */
  MEMBERSHIP_PENDING: 'MEMBERSHIP_PENDING',
  /** 사용 가능 → 역할별 첫 화면 */
  READY: 'READY',
} as const;
export type SessionState = (typeof SessionState)[keyof typeof SessionState];
