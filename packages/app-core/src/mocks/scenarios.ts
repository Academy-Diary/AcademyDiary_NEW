/**
 * MSW 시나리오 (0-5 Q7, 1-1 계획 1.1 MSW 행). 개발 서버는 `?mock=<이름>`으로 고른다(`vite --mode mock` = `dev:mock`일 때만).
 * tester가 "잘못된 응답 데이터"를 같은 시나리오로 재현할 수 있게 오류 시나리오도 둔다.
 * 가짜 서버는 로그인·로그아웃 결과를 기억한다(handlers.ts `MockAuthState`) — 새로고침하면 시나리오 처음으로 돌아간다.
 */
import type { SessionResponse } from '@academy/shared';

import { mobileSessions } from './fixtures/mobile-session.js';
import { webSessions } from './fixtures/session.js';

/** 서버에 닿지 못하거나 서버가 실패함: 500 / 연결 실패 / 응답 없음(앱의 시간 초과까지 기다림) */
export type MockFailure = 'server-error' | 'network-error' | 'timeout';

/**
 * 재발급 결과 (01-auth 3.2): ok / unauthorized(401) / csrf(403 `CSRF_REJECTED`) /
 * concurrent(매번 409) / concurrent-once(재발급마다 409 한 번 뒤 성공) / rate-limited(429 + `retryAfter`)
 */
export type MockRefreshResult =
  'ok' | 'unauthorized' | 'csrf' | 'concurrent' | 'concurrent-once' | 'rate-limited' | MockFailure;

/**
 * 로그인 결과 (01-auth 3.1, 화면 2.2): invalid-credentials(401) / rate-limited(429 + `retryAfter`) /
 * validation(400 아이디 칸 `TOO_LONG`) / validation-form(400 `field: ''`) / csrf(403)
 */
export type MockLoginResult =
  | 'ok'
  | 'invalid-credentials'
  | 'rate-limited'
  | 'validation'
  | 'validation-form'
  | 'csrf'
  | MockFailure;

/** 로그아웃 결과 (01-auth 3.5, 화면 6장): unauthorized(401 — 화면은 성공과 같게) / csrf(403) */
export type MockLogoutResult = 'ok' | 'unauthorized' | 'csrf' | MockFailure;

export interface MockScenario {
  /** 앱 시작 재발급(아직 토큰을 발급하지 않았을 때)의 결과 */
  refresh: MockRefreshResult;
  /** 사용 중 재발급(로그인·재발급 성공 뒤)의 결과. 없으면 ok */
  refreshInUse?: MockRefreshResult;
  /** 세션 응답: ok / invalid(스키마 불일치 → L-S3a) / html(HTML 본문) / server-error(500) / slow(2초 지연 — 로딩 확인) */
  session: 'ok' | 'invalid' | 'html' | 'server-error' | 'slow';
  /** 로그인된 사람의 세션 (재발급·세션 조회·로그인 성공 응답). null이면 로그인은 401 */
  data: SessionResponse | null;
  /** 사용 중 만료 흉내: 발급한 access가 이 시간(ms) 뒤 401 `AUTH_TOKEN_EXPIRED`. 없으면 만료되지 않음 */
  accessTtlMs?: number;
  /** 429 응답의 `Retry-After` 헤더 값 (없으면 헤더 없음) */
  retryAfter?: string;
  login?: MockLoginResult;
  logout?: MockLogoutResult;
}

/** 사용 중 만료 시나리오의 access 수명 — 화면을 열고 30초 뒤 다음 요청이 401 → 재발급 */
export const IN_USE_ACCESS_TTL_MS = 30_000;

const ok = (data: SessionResponse): MockScenario => ({ refresh: 'ok', session: 'ok', data });

/** 웹·모바일 공통: 시작·로그인·로그아웃·사용 중 만료. `base` = 로그인하면 받는 세션 */
function commonScenarios(base: SessionResponse) {
  /** 로그아웃 상태로 시작 → 로그인 화면 */
  const signedOut = (extra: Partial<MockScenario> = {}): MockScenario => ({
    refresh: 'unauthorized',
    session: 'ok',
    data: base,
    ...extra,
  });
  /** 로그인 상태로 시작, 30초 뒤 access 만료 → 사용 중 재발급 */
  const inUse = (
    refreshInUse: MockRefreshResult,
    extra: Partial<MockScenario> = {},
  ): MockScenario => ({
    ...ok(base),
    accessTtlMs: IN_USE_ACCESS_TTL_MS,
    refreshInUse,
    ...extra,
  });
  return {
    /** 로그인 안 됨 — 시작 재발급 401 → 로그인 화면(배너 없음). 로그인하면 성공 */
    'signed-out': signedOut(),
    'refresh-error': { refresh: 'server-error', session: 'ok', data: null },
    offline: { refresh: 'network-error', session: 'ok', data: null },
    'session-invalid': { refresh: 'ok', session: 'invalid', data: null },
    'session-html': { refresh: 'ok', session: 'html', data: null },
    'session-error': { refresh: 'ok', session: 'server-error', data: null },

    // 로그인 실패 (화면 4.1 결과별 표)
    'login-invalid': signedOut({ login: 'invalid-credentials' }),
    'login-locked': signedOut({ login: 'rate-limited', retryAfter: '900' }),
    'login-throttled': signedOut({ login: 'rate-limited', retryAfter: '30' }),
    'login-rate-limited-no-header': signedOut({ login: 'rate-limited' }),
    'login-validation': signedOut({ login: 'validation' }),
    'login-validation-form': signedOut({ login: 'validation-form' }),
    'login-csrf': signedOut({ login: 'csrf' }),
    'login-error': signedOut({ login: 'server-error' }),
    'login-timeout': signedOut({ login: 'timeout' }),
    'login-offline': signedOut({ login: 'network-error' }),

    // 로그아웃 실패 (화면 6장)
    'logout-error': { ...ok(base), logout: 'server-error' },
    'logout-timeout': { ...ok(base), logout: 'timeout' },
    'logout-offline': { ...ok(base), logout: 'network-error' },
    'logout-csrf': { ...ok(base), logout: 'csrf' },
    'logout-unauthorized': { ...ok(base), logout: 'unauthorized' },

    // 사용 중 만료 (화면 2.3·2.8) — 30초 뒤 다음 요청에서
    'expire-in-use': inUse('ok'),
    'expire-signed-out': inUse('unauthorized'),
    'expire-csrf': inUse('csrf'),
    'expire-concurrent-once': inUse('concurrent-once'),
    'expire-concurrent': inUse('concurrent'),
    'expire-rate-limited': inUse('rate-limited', { retryAfter: '30' }),
  } satisfies Record<string, MockScenario>;
}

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
  ...commonScenarios(webSessions.chiefReady),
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
  ...commonScenarios(mobileSessions.parentReady),
  'session-slow': { refresh: 'ok', session: 'slow', data: mobileSessions.parentReady },
} satisfies Record<string, MockScenario>;

export type MobileScenarioName = keyof typeof mobileScenarios;
export const DEFAULT_MOBILE_SCENARIO: MobileScenarioName = 'parent-ready';

export function isMobileScenarioName(value: unknown): value is MobileScenarioName {
  return typeof value === 'string' && Object.hasOwn(mobileScenarios, value);
}
