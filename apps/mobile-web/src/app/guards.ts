/**
 * 경로 진입 검사 (beforeLoad). 전체 화면 분기는 `session.state`만 본다(00-common 7.6, 01-auth 3장 모바일 열).
 * 탭 경로 권한(L-S4)은 tabs-config 표(역할별 탭)로 검사한다.
 */
import { canEnterMobileAcademy, sessionQueryOptions } from '@academy/app-core';
import type { SessionResponse } from '@academy/shared';
import { redirect } from '@tanstack/react-router';

import { FIRST_TAB, rolesForTab, tabs, type TabKey } from '../nav/tabs-config.ts';
import { ForbiddenRouteError } from '../states/errors.ts';
import type { RouterContext } from './context.ts';

/** 로그인 확인 → 세션. 로그인 안 됐으면 로그인 화면(시작 실패는 배너 없음 — L-S8 표) */
export async function requireSession(context: RouterContext): Promise<SessionResponse> {
  await context.auth.ensureStarted();
  if (!context.auth.isSignedIn()) throw redirect({ to: '/login', replace: true });
  return context.queryClient.ensureQueryData(sessionQueryOptions(context.api));
}

/** 탭 화면에 들어갈 수 있는지 → 아니면 전체 화면 상태(/status). 운영자도 모바일에서는 L-S9(판정 1) */
export function assertAcademyReady(session: SessionResponse): void {
  if (!canEnterMobileAcademy(session)) throw redirect({ to: '/status', replace: true });
}

/** 첫 화면 (학부모·학생 모두 출석 탭 — 00-layout 3.2) */
export function firstPageFor(session: SessionResponse): string {
  return canEnterMobileAcademy(session) ? tabs[FIRST_TAB].to : '/status';
}

/**
 * 탭 경로 beforeLoad: 활성 학원 역할이 이 탭을 쓰는지 → 아니면 콘텐츠 영역 L-S4 (리다이렉트하지 않음).
 * 예: 학생이 학원비 탭 주소, 학부모가 퀴즈 탭 주소로 직접 들어옴.
 */
export function tabGuard(key: TabKey) {
  return async ({ context }: { context: RouterContext }): Promise<void> => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions(context.api));
    const allowed = rolesForTab(key);
    const role = session.activeAcademy?.role ?? null;
    if (!role || !(allowed as readonly string[]).includes(role)) {
      throw new ForbiddenRouteError(allowed);
    }
  };
}
