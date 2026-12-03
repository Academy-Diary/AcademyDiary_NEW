/**
 * 세션 쿼리 (00-common 7.6, 01-auth 3.4). 전체 화면 분기는 `session.state`만 본다(토큰 decode 금지).
 * 응답은 shared `SessionResponseSchema`로 방어 파싱 — 스키마와 다르면 ApiError(invalidResponse) → L-S3a.
 */
import {
  MemberRole,
  MemberStatus,
  MOBILE_ROLES,
  SessionResponseSchema,
  SessionState,
  SystemRole,
  WEB_ROLES,
  type SessionMembership,
  type SessionResponse,
} from '@academy/shared';
import { queryOptions } from '@tanstack/react-query';

import type { ApiClient } from '../http/client.js';
import { queryKeys } from '../query/keys.js';

export const SESSION_PATH = '/auth/session';

export function fetchSession(api: ApiClient, signal?: AbortSignal): Promise<SessionResponse> {
  return api.get(SESSION_PATH, { schema: SessionResponseSchema, signal });
}

/** 세션 쿼리 옵션. 화면 전환마다 다시 받지 않도록 staleTime을 길게 두고, 403 학원 상태·[새로고침]에서 무효화한다 */
export function sessionQueryOptions(api: ApiClient) {
  return queryOptions({
    queryKey: queryKeys.session(),
    queryFn: ({ signal }) => fetchSession(api, signal),
    staleTime: Infinity,
  });
}

export function isAdmin(session: SessionResponse): boolean {
  return session.user.systemRole === SystemRole.ADMIN;
}

/** 이용 가능 상태(READY)이고 승인 확인 화면(L-S5d)을 볼 필요가 없음 → 학원 화면으로 들어갈 수 있음 */
export function canEnterAcademy(session: SessionResponse): boolean {
  return (
    session.state === SessionState.READY &&
    session.activeAcademy !== null &&
    !session.activeAcademy.approvalAckRequired
  );
}

/** 웹 역할(원장·강사)인지 (00-common 7.6) */
export function isWebRole(role: MemberRole | null | undefined): boolean {
  return role != null && (WEB_ROLES as readonly string[]).includes(role);
}

/**
 * 웹 학원 화면에 들어갈 수 있음 = canEnterAcademy + 활성 역할이 웹 역할 (QA B-4).
 * READY인데 학부모·학생 역할(잘못된 데이터)이면 들어가지 않고 /status(L-S9)에 머문다.
 */
export function canEnterWebAcademy(session: SessionResponse): boolean {
  return canEnterAcademy(session) && isWebRole(session.activeAcademy?.role);
}

/**
 * 웹 학원 전환 목록에 보일 소속 (00-layout 2.3): 원장·강사만, 반려·퇴사 소속은 표시하지 않음.
 * 서버가 이미 걸러 주지만(7.6) 방어적으로 한 번 더 거른다.
 */
export function webMemberships(session: SessionResponse): SessionMembership[] {
  return session.memberships.filter(
    (m) =>
      isWebRole(m.role) &&
      m.memberStatus !== MemberStatus.REJECTED &&
      m.memberStatus !== MemberStatus.LEFT,
  );
}

/** 모바일 역할(학부모·학생)인지 (00-common 7.6) */
export function isMobileRole(role: MemberRole | null | undefined): boolean {
  return role != null && (MOBILE_ROLES as readonly string[]).includes(role);
}

/**
 * 모바일 학원 화면(탭)에 들어갈 수 있음 = READY + 활성 역할이 학부모·학생.
 * 승인 확인(L-S5d)은 원장 전용이라 모바일에서는 보지 않는다(01-auth 3장 판정 11 "—").
 * READY인데 원장·강사 역할(잘못된 데이터)이면 /status(L-S9 모바일)에 머문다.
 */
export function canEnterMobileAcademy(session: SessionResponse): boolean {
  return (
    session.state === SessionState.READY &&
    session.activeAcademy !== null &&
    isMobileRole(session.activeAcademy.role)
  );
}

/** 모바일 학원 전환 목록에 보일 소속: 학부모·학생만, 반려·해제 소속은 빼고 (00-layout 3.3, 방어적으로 한 번 더) */
export function mobileMemberships(session: SessionResponse): SessionMembership[] {
  return session.memberships.filter(
    (m) =>
      isMobileRole(m.role) &&
      m.memberStatus !== MemberStatus.REJECTED &&
      m.memberStatus !== MemberStatus.LEFT,
  );
}

/** 활성 학원 역할 (웹은 CHIEF·TEACHER) */
export function activeRole(session: SessionResponse): MemberRole | null {
  return session.activeAcademy?.role ?? null;
}
