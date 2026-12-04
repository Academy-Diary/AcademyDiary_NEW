/**
 * 경로 진입 검사 (beforeLoad). 전체 화면 분기는 `session.state`만 본다(00-common 7.6, 01-auth 3장 모바일 열).
 * 탭 경로 권한(L-S4) 검사는 C1-3에서 더한다.
 */
import { canEnterMobileAcademy, sessionQueryOptions } from '@academy/app-core';
import type { SessionResponse } from '@academy/shared';
import { redirect } from '@tanstack/react-router';

import { FIRST_TAB, tabs } from '../nav/tabs-config.ts';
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
