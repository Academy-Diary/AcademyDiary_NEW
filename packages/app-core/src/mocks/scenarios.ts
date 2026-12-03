/**
 * MSW 시나리오 (0-5 Q7). 개발 서버는 `?mock=<이름>`으로 고른다(`vite --mode mock` = `dev:mock`일 때만).
 * tester가 "잘못된 응답 데이터"를 같은 시나리오로 재현할 수 있게 오류 시나리오도 둔다.
 */
import type { SessionResponse } from '@academy/shared';

import { mobileSessions } from './fixtures/mobile-session.js';
import { webSessions } from './fixtures/session.js';

export interface MockScenario {
  /** 재발급 결과: ok / unauthorized(401 → 로그인 화면) / server-error(500 → L-S3a) / network-error(L-S7) */
  refresh: 'ok' | 'unauthorized' | 'server-error' | 'network-error';
  /** 세션 응답: ok / invalid(스키마 불일치 → L-S3a) / html(HTML 본문) / server-error(500) / slow(2초 지연 — 로딩 확인) */
  session: 'ok' | 'invalid' | 'html' | 'server-error' | 'slow';
  /** session = 'ok'·'slow'일 때 돌려줄 세션 */
  data: SessionResponse | null;
}

const ok = (data: SessionResponse): MockScenario => ({ refresh: 'ok', session: 'ok', data });

/** 웹·모바일 공통 오류 시나리오 (재발급·세션 응답) */
const errorScenarios = {
  /** 로그인 안 됨 — 시작 재발급 401 → 로그인 화면(배너 없음) */
  'signed-out': { refresh: 'unauthorized', session: 'ok', data: null },
  'refresh-error': { refresh: 'server-error', session: 'ok', data: null },
  offline: { refresh: 'network-error', session: 'ok', data: null },
  'session-invalid': { refresh: 'ok', session: 'invalid', data: null },
  'session-html': { refresh: 'ok', session: 'html', data: null },
  'session-error': { refresh: 'ok', session: 'server-error', data: null },
} satisfies Record<string, MockScenario>;

export const webScenarios = {
  'chief-ready': ok(webSessions.chiefReady),
  'chief-multi': ok(webSessions.chiefMulti),
  'teacher-ready': ok(webSessions.teacherReady),
  'chief-approved': ok(webSessions.chiefApproved),
  'chief-pending': ok(webSessions.chiefPending),
  'chief-reapplied': ok(webSessions.chiefReapplied),
  'chief-rejected': ok(webSessions.chiefRejected),
  'chief-rejected-no-reason': ok(webSessions.chiefRejectedNoReason),
  'chief-suspended': ok(webSessions.chiefSuspended),
  'teacher-pending': ok(webSessions.teacherPending),
  'teacher-pending-multi': ok(webSessions.teacherPendingMulti),
  'teacher-rejected': ok(webSessions.teacherRejected),
  'teacher-suspended': ok(webSessions.teacherSuspended),
  'teacher-inactive': ok(webSessions.teacherInactive),
  'membership-inactive-null': ok(webSessions.membershipInactiveNull),
  'no-academy': ok(webSessions.noAcademy),
  admin: ok(webSessions.admin),
  'admin-chief': ok(webSessions.adminChief),
  ...errorScenarios,
  'session-slow': { refresh: 'ok', session: 'slow', data: webSessions.chiefReady },
} satisfies Record<string, MockScenario>;

export type WebScenarioName = keyof typeof webScenarios;
export const DEFAULT_WEB_SCENARIO: WebScenarioName = 'chief-ready';

export function isWebScenarioName(value: unknown): value is WebScenarioName {
  return typeof value === 'string' && Object.hasOwn(webScenarios, value);
}

/** 모바일 웹 시나리오 (`apps/mobile-web` 개발 서버 `?mock=`·테스트) */
export const mobileScenarios = {
  'parent-ready': ok(mobileSessions.parentReady),
  'parent-multi': ok(mobileSessions.parentMulti),
  'student-ready': ok(mobileSessions.studentReady),
  'student-consent': ok(mobileSessions.studentConsent),
  'parent-suspended': ok(mobileSessions.parentSuspended),
  'parent-suspended-multi': ok(mobileSessions.parentSuspendedMulti),
  'parent-inactive': ok(mobileSessions.parentInactive),
  'membership-inactive-null': ok(mobileSessions.membershipInactiveNull),
  'no-academy': ok(mobileSessions.mobileNoAcademy),
  'wrong-role': ok(mobileSessions.mobileWrongRole),
  /** 운영자(소속 없음) — 모바일에서는 L-S9 */
  admin: ok(mobileSessions.admin),
  ...errorScenarios,
  'session-slow': { refresh: 'ok', session: 'slow', data: mobileSessions.parentReady },
} satisfies Record<string, MockScenario>;

export type MobileScenarioName = keyof typeof mobileScenarios;
export const DEFAULT_MOBILE_SCENARIO: MobileScenarioName = 'parent-ready';

export function isMobileScenarioName(value: unknown): value is MobileScenarioName {
  return typeof value === 'string' && Object.hasOwn(mobileScenarios, value);
}
