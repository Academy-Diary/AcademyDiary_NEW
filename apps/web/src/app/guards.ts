/**
 * 경로 진입 검사 (beforeLoad). 전체 화면 분기는 `session.state`만 본다(00-common 7.6).
 */
import { canEnterWebAcademy, isAdmin, sessionQueryOptions } from '@academy/app-core';
import { MemberRole, SessionState, SystemRole, type SessionResponse } from '@academy/shared';
import { redirect } from '@tanstack/react-router';

import { academyMenu, FIRST_PAGE, type AcademyMenuId } from '../nav/menu-config.ts';
import { ForbiddenRouteError } from '../states/errors.ts';
import type { RouterContext } from './context.ts';

/** 로그인 확인 → 세션. 로그인 안 됐으면 로그인 화면(시작 실패는 배너 없음 — L-S8 표) */
export async function requireSession(context: RouterContext): Promise<SessionResponse> {
  await context.auth.ensureStarted();
  if (!context.auth.isSignedIn()) throw redirect({ to: '/login', replace: true });
  return context.queryClient.ensureQueryData(sessionQueryOptions(context.api));
}

/** 학원이 막혀 있지 않은지 → 아니면 전체 화면 상태(/status), 소속 없는 운영자는 운영자 영역 */
export function assertAcademyReady(session: SessionResponse): void {
  if (canEnterWebAcademy(session)) return;
  if (isAdmin(session) && session.state === SessionState.NO_ACADEMY) {
    throw redirect({ to: FIRST_PAGE.ADMIN, replace: true });
  }
  throw redirect({ to: '/status', replace: true });
}

/** 활성 학원 역할이 메뉴 권한에 들어 있는지 → 아니면 L-S4 (리다이렉트하지 않음) */
export function assertRole(session: SessionResponse, allowed: readonly MemberRole[]): void {
  const role = session.activeAcademy?.role ?? null;
  if (!role || !allowed.includes(role)) throw new ForbiddenRouteError(allowed, role);
}

/** 운영자 영역 beforeLoad: 운영자가 아니면 L-S4 (자식 경로의 beforeLoad·loader가 돌기 전에 — QA B-13) */
export function assertAdmin(session: SessionResponse): void {
  if (!isAdmin(session)) {
    throw new ForbiddenRouteError([SystemRole.ADMIN], session.activeAcademy?.role ?? null);
  }
}

/** 역할별 첫 화면 (2.2 Q-W3) */
export function firstPageFor(session: SessionResponse): string {
  const role = session.activeAcademy?.role;
  if (role === MemberRole.CHIEF) return FIRST_PAGE.CHIEF;
  if (role === MemberRole.TEACHER) return FIRST_PAGE.TEACHER;
  if (isAdmin(session)) return FIRST_PAGE.ADMIN;
  return '/status';
}

/** 메뉴 경로 beforeLoad: 활성 학원 역할 검사 → 실패 시 콘텐츠 영역 L-S4 */
export function academyMenuGuard(id: AcademyMenuId) {
  return async ({ context }: { context: RouterContext }) => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions(context.api));
    assertRole(session, academyMenu[id].roles);
  };
}
