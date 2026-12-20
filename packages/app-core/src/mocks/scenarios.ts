/**
 * MSW 시나리오 (0-5 Q7, 1-1 계획 1.1 MSW 행·6.1). 개발 서버는 `?mock=<이름>`으로 고른다(`vite --mode mock` = `dev:mock`일 때만).
 * tester가 "잘못된 응답 데이터"를 같은 시나리오로 재현할 수 있게 오류 시나리오도 둔다.
 * 가짜 서버는 로그인·전환·로그아웃 결과를 기억한다(handlers.ts `MockAuthState`) — 새로고침하면 시나리오 처음으로 돌아간다.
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
 * validation(400 아이디 칸 `TOO_LONG`) / validation-form(400 `field: ''`) / csrf(403) / empty-body(200인데 본문 없음)
 */
export type MockLoginResult =
  | 'ok'
  | 'invalid-credentials'
  | 'rate-limited'
  | 'validation'
  | 'validation-form'
  | 'csrf'
  | 'empty-body'
  | MockFailure;

/**
 * 전환 결과 (01-auth 3.3): ok = 서버처럼 판정(목록 밖 404, `selectable: false` 409) /
 * not-found·not-selectable = 어떤 학원이든 404·409 / invalid-session(200인데 `session`이 깨짐)
 */
export type MockSwitchResult =
  'ok' | 'not-found' | 'not-selectable' | 'invalid-session' | MockFailure;

/** 로그아웃 결과 (01-auth 3.5, 화면 6장): unauthorized(401 — 화면은 성공과 같게) / csrf(403) */
export type MockLogoutResult = 'ok' | 'unauthorized' | 'csrf' | MockFailure;

export interface MockScenario {
  /** 앱 시작 재발급(아직 토큰을 발급하지 않았을 때)의 결과 */
  refresh: MockRefreshResult;
  /** 사용 중 재발급(로그인·재발급 성공 뒤)의 결과. 없으면 ok */
  refreshInUse?: MockRefreshResult;
  /**
   * 세션 응답: ok / invalid(스키마 불일치 → L-S3a) / html(HTML 본문) / server-error(500) / slow(2초 지연 — 로딩 확인) /
   * raw(`rawSession`을 그대로 — 잘못된 데이터) / timeout(응답 없음 — 앱의 시간 초과가 끊는다)
   */
  session: 'ok' | 'invalid' | 'html' | 'server-error' | 'slow' | 'raw' | 'timeout';
  /** 로그인된 사람의 세션 (재발급·세션 조회·로그인 성공 응답). null이면 로그인은 401 */
  data: SessionResponse | null;
  /** session = 'raw'일 때 그대로 돌려줄 본문 (스키마를 통과하지 않는 값) */
  rawSession?: unknown;
  /** 사용 중 만료 흉내: 발급한 access가 이 시간(ms) 뒤 401 `AUTH_TOKEN_EXPIRED`. 없으면 만료되지 않음 */
  accessTtlMs?: number;
  /** 429 응답의 `Retry-After` 헤더 값 (없으면 헤더 없음) */
  retryAfter?: string;
  login?: MockLoginResult;
  switchAcademy?: MockSwitchResult;
  logout?: MockLogoutResult;
}

/** 사용 중 만료 시나리오의 access 수명 — 화면을 열고 30초 뒤 다음 요청이 401 → 재발급 */
export const IN_USE_ACCESS_TTL_MS = 30_000;

const ok = (data: SessionResponse): MockScenario => ({ refresh: 'ok', session: 'ok', data });

/** 학원명을 모두 바꾼 세션 (빈 문자열·매우 긴 이름 — 화면이 깨지지 않는지) */
function renameAcademies(
  session: SessionResponse,
  rename: (name: string) => string,
): SessionResponse {
  return {
    ...session,
    activeAcademy: session.activeAcademy && {
      ...session.activeAcademy,
      academyName: rename(session.activeAcademy.academyName),
    },
    memberships: session.memberships.map((m) => ({ ...m, academyName: rename(m.academyName) })),
  };
}

const LONG_TEXT = '아주아주길고긴이름을가진'.repeat(8);

/**
 * 웹·모바일 공통: 시작·로그인·전환·로그아웃·사용 중 만료·잘못된 데이터.
 * `base` = 로그인하면 받는 세션, `multi` = 학원 여러 개(전환 시나리오)
 */
function commonScenarios(base: SessionResponse, multi: SessionResponse) {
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
  const { selectable: _s, ...membershipWithoutSelectable } = multi.memberships[0] ?? {};
  return {
    /** 로그인 안 됨 — 시작 재발급 401 → 로그인 화면(배너 없음). 로그인하면 성공 */
    'signed-out': signedOut(),
    'refresh-error': { refresh: 'server-error', session: 'ok', data: null },
    'refresh-timeout': { refresh: 'timeout', session: 'ok', data: null },
    offline: { refresh: 'network-error', session: 'ok', data: null },
    /** 시작 재발급 403 → 로그인 화면(배너 없음, 7.15.2) */
    'refresh-csrf': signedOut({ refresh: 'csrf' }),
    /** 시작 재발급 409 두 번 → L-S3a */
    'refresh-concurrent': { refresh: 'concurrent', session: 'ok', data: base },
    /** 시작 재발급 429 → 2.5 요청 제한 화면 */
    'refresh-rate-limited': {
      refresh: 'rate-limited',
      session: 'ok',
      data: base,
      retryAfter: '120',
    },
    'session-invalid': { refresh: 'ok', session: 'invalid', data: null },
    'session-html': { refresh: 'ok', session: 'html', data: null },
    'session-error': { refresh: 'ok', session: 'server-error', data: null },
    /** 세션 조회가 응답 없음 → 시간 초과·재시도 1회 뒤 L-S3a (조회는 쿼리 취소 신호를 넘긴다 — tester C1-4 B-3) */
    'session-timeout': { refresh: 'ok', session: 'timeout', data: null },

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

    // 학원 전환 실패 (화면 4.3) — 학원 여러 개로 시작
    'switch-not-found': { ...ok(multi), switchAcademy: 'not-found' },
    'switch-not-selectable': { ...ok(multi), switchAcademy: 'not-selectable' },
    'switch-error': { ...ok(multi), switchAcademy: 'server-error' },
    'switch-timeout': { ...ok(multi), switchAcademy: 'timeout' },
    'switch-offline': { ...ok(multi), switchAcademy: 'network-error' },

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

    // 잘못된 데이터 (1-1 계획 6.1 — tester용)
    'memberships-empty': ok({ ...multi, memberships: [] }),
    'academy-name-empty': ok(renameAcademies(multi, () => '')),
    'academy-name-long': ok({
      ...renameAcademies(multi, (name) => `${name}${LONG_TEXT}`),
      user: { ...multi.user, name: `${multi.user.name}${LONG_TEXT}` },
    }),
    /** `memberships[].selectable` 누락 → 세션 형식 오류(L-S3a) */
    'selectable-missing': {
      ...ok(multi),
      session: 'raw',
      rawSession: { ...multi, memberships: [membershipWithoutSelectable] },
    },
    /** 모르는 `state` 값 → 세션 형식 오류(L-S3a) */
    'state-unknown': {
      ...ok(base),
      session: 'raw',
      rawSession: { ...base, state: 'SOMETHING_NEW' },
    },
    'login-retry-after-invalid': signedOut({ login: 'rate-limited', retryAfter: 'abc' }),
    'login-empty-body': signedOut({ login: 'empty-body' }),
    'switch-session-invalid': { ...ok(multi), switchAcademy: 'invalid-session' },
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
  ...commonScenarios(webSessions.chiefReady, webSessions.chiefMulti),
  'session-slow': { refresh: 'ok', session: 'slow', data: webSessions.chiefReady },
  /** L-S5a인데 세션 조회가 2초 걸림 → [새로고침]이 2초 동안 "새로고침 중" (글자 확대 e2e — 버튼 크기 유지, design-system 7.1 loading) */
  'chief-pending-slow': { refresh: 'ok', session: 'slow', data: webSessions.chiefPending },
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
  ...commonScenarios(mobileSessions.parentReady, mobileSessions.parentMulti),
  'session-slow': { refresh: 'ok', session: 'slow', data: mobileSessions.parentReady },
  /** L-S5c인데 세션 조회가 2초 걸림 → [새로고침]이 2초 동안 "확인 중" (글자 확대 e2e — 버튼 크기 유지, design-system 7.1 loading) */
  'student-consent-slow': { refresh: 'ok', session: 'slow', data: mobileSessions.studentConsent },
} satisfies Record<string, MockScenario>;

export type MobileScenarioName = keyof typeof mobileScenarios;
export const DEFAULT_MOBILE_SCENARIO: MobileScenarioName = 'parent-ready';

export function isMobileScenarioName(value: unknown): value is MobileScenarioName {
  return typeof value === 'string' && Object.hasOwn(mobileScenarios, value);
}
