// 인증 MSW 시나리오 — 로그인·로그아웃·재발급(시작·사용 중 만료) (1-1 계획 1.1 MSW 행)
// 앱이 쓰는 클라이언트·인증 동작으로 결과를 확인한다. 전환·잘못된 데이터는 switch-and-bad-data.test.ts
import { SessionResponseSchema } from '@academy/shared';
import { getResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { login, logout } from '../auth/actions.js';
import { fetchSession } from '../auth/session.js';
import { bodyTransport } from '../auth/transport.js';
import type { ApiClientConfig } from '../http/client.js';
import { NetworkError, RefreshRejectedError, TimeoutError } from '../http/errors.js';
import {
  api,
  call,
  credentials,
  expectErrorBody,
  gatedRequest,
  hangingApi,
  memoryStorage,
  mockState,
  pick,
  plainRequest,
  refreshCalls,
} from '../test/mock-server.js';
import { mobileSessions } from './fixtures/mobile-session.js';
import { webSessions } from './fixtures/session.js';
import { createMockHandlers, MOCK_ACCESS_TOKEN } from './handlers.js';
import {
  IN_USE_ACCESS_TTL_MS,
  mobileScenarios,
  webScenarios,
  type WebScenarioName,
} from './scenarios.js';

describe('시나리오 데이터', () => {
  const all = [...Object.entries(webScenarios), ...Object.entries(mobileScenarios)];
  it.each(all.filter(([, s]) => s.data !== null))('%s 세션은 스키마를 통과한다', (_name, s) => {
    expect(SessionResponseSchema.safeParse(s.data).success).toBe(true);
  });
});

describe('에러 응답 형식 (00-common 5.1·5.3)', () => {
  it.each([
    ['signed-out', '/auth/refresh', 401, 'AUTH_REFRESH_INVALID'],
    ['refresh-csrf', '/auth/refresh', 403, 'CSRF_REJECTED'],
    ['refresh-concurrent', '/auth/refresh', 409, 'AUTH_REFRESH_CONCURRENT'],
    ['refresh-rate-limited', '/auth/refresh', 429, 'RATE_LIMITED'],
    ['refresh-error', '/auth/refresh', 500, 'INTERNAL_ERROR'],
    ['login-invalid', '/auth/login', 401, 'AUTH_INVALID_CREDENTIALS'],
    ['login-locked', '/auth/login', 429, 'RATE_LIMITED'],
    ['login-validation', '/auth/login', 400, 'VALIDATION_FAILED'],
    ['login-validation-form', '/auth/login', 400, 'VALIDATION_FAILED'],
    ['login-csrf', '/auth/login', 403, 'CSRF_REJECTED'],
    ['login-error', '/auth/login', 500, 'INTERNAL_ERROR'],
    ['logout-error', '/auth/logout', 500, 'INTERNAL_ERROR'],
    ['logout-csrf', '/auth/logout', 403, 'CSRF_REJECTED'],
    ['logout-unauthorized', '/auth/logout', 401, 'AUTH_REQUIRED'],
  ] as const)('%s %s → %i %s', async (name, path, status, code) => {
    pick(name);
    await expectErrorBody(await call(path, { body: {} }), status, code);
  });

  it.each([
    ['expire-csrf', 403, 'CSRF_REJECTED'],
    ['expire-concurrent', 409, 'AUTH_REFRESH_CONCURRENT'],
    ['expire-rate-limited', 429, 'RATE_LIMITED'],
  ] as const)('%s: 사용 중 재발급 → %i %s', async (name, status, code) => {
    pick(name);
    await call('/auth/refresh', { body: {} }); // 시작 재발급 성공 → 로그인 상태
    await expectErrorBody(await call('/auth/refresh', { body: {} }), status, code);
  });

  it('세션: 토큰 없음 401 AUTH_REQUIRED, session-error 500', async () => {
    await expectErrorBody(await call('/auth/session', { method: 'GET' }), 401, 'AUTH_REQUIRED');
    pick('session-error');
    const response = await call('/auth/session', { method: 'GET', token: MOCK_ACCESS_TOKEN });
    await expectErrorBody(response, 500, 'INTERNAL_ERROR');
  });
});

describe('로그인 (01-auth 3.1, 화면 2.2)', () => {
  it('signed-out: 시작은 로그인 화면, 로그인하면 세션을 받고 그 뒤 세션 조회·재발급이 된다', async () => {
    pick('signed-out');
    const client = api();
    await expect(client.start()).resolves.toMatchObject({ status: 'signed-out' });
    await expect(login(client, credentials)).resolves.toEqual(webSessions.chiefReady);
    await expect(fetchSession(client)).resolves.toEqual(webSessions.chiefReady);
    // 새로고침 흉내: 같은 가짜 서버에 새 클라이언트 → 재발급 성공
    await expect(api().start()).resolves.toEqual({ status: 'signed-in' });
  });

  it('BODY: 응답 refresh를 저장소에 넣는다', async () => {
    pick(mobileScenarios['signed-out']);
    const { storage, box } = memoryStorage(null);
    const client = api({ transport: bodyTransport(storage) });
    await expect(login(client, { ...credentials, product: 'MOBILE' })).resolves.toEqual(
      mobileSessions.parentReady,
    );
    expect(box.value).toMatch(/^mock-refresh-/);
  });

  it.each([
    ['login-invalid', { status: 401, code: 'AUTH_INVALID_CREDENTIALS' }],
    ['login-locked', { status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 900 }],
    ['login-throttled', { status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 30 }],
    ['login-rate-limited-no-header', { status: 429, retryAfterSeconds: null }],
    [
      'login-validation',
      {
        status: 400,
        code: 'VALIDATION_FAILED',
        fieldErrors: [
          { field: 'loginId', code: 'TOO_LONG', message: '아이디는 30자 이하로 입력해 주세요' },
        ],
      },
    ],
    [
      'login-validation-form',
      { status: 400, fieldErrors: [expect.objectContaining({ field: '', code: 'INVALID_TYPE' })] },
    ],
    ['login-csrf', { status: 403, code: 'CSRF_REJECTED' }],
    ['login-error', { status: 500, requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) }],
  ] as const)('%s → ApiError %o', async (name, expected) => {
    pick(name);
    await expect(login(api(), credentials)).rejects.toMatchObject(expected);
  });

  it('login-offline → NetworkError, login-timeout → TimeoutError', async () => {
    pick('login-offline');
    await expect(login(api(), credentials)).rejects.toBeInstanceOf(NetworkError);
    pick('login-timeout');
    await expect(login(hangingApi(), credentials)).rejects.toBeInstanceOf(TimeoutError);
  });
});

describe('로그아웃 (01-auth 3.5, 화면 6장)', () => {
  it('성공 → 옛 access는 AUTH_SESSION_REVOKED, 재발급은 401 (새로고침하면 로그인 화면)', async () => {
    pick('chief-ready');
    const client = api();
    await client.start();
    await expect(logout(client)).resolves.toBeUndefined();
    const session = await call('/auth/session', { method: 'GET', token: MOCK_ACCESS_TOKEN });
    await expectErrorBody(session, 401, 'AUTH_SESSION_REVOKED');
    await expect(api().start()).resolves.toMatchObject({ status: 'signed-out' });
  });

  it('logout-unauthorized → 성공과 같게 끝나고, 그 뒤 재발급은 401', async () => {
    pick('logout-unauthorized');
    const client = api();
    await client.start();
    await expect(logout(client)).resolves.toBeUndefined();
    await expect(api().start()).resolves.toMatchObject({ status: 'signed-out' });
  });

  it.each([
    ['logout-error', { status: 500 }],
    ['logout-csrf', { status: 403, code: 'CSRF_REJECTED' }],
  ] as const)('%s → 실패를 던지고 로그인은 유지된다', async (name, expected) => {
    pick(name);
    const client = api();
    await client.start();
    await expect(logout(client)).rejects.toMatchObject(expected);
    await expect(fetchSession(client)).resolves.toEqual(webSessions.chiefReady);
  });

  it.each([
    ['logout-offline', NetworkError],
    ['logout-timeout', TimeoutError],
  ] as const)('%s → %o, 서버 세션은 그대로 (새로고침해도 로그인)', async (name, type) => {
    pick(name);
    const client = api();
    await client.start();
    // 응답 없음만 짧은 시간 초과로 보낸다 (오프라인은 바로 실패 — 짧으면 부하 때 시간 초과로 바뀔 수 있음)
    const sender = type === TimeoutError ? hangingApi(client) : client;
    await expect(logout(sender)).rejects.toBeInstanceOf(type);
    await expect(api().start()).resolves.toEqual({ status: 'signed-in' });
  });
});

describe('사용 중 만료 (화면 2.3·2.8)', () => {
  /** 로그인 상태로 시작 → 첫 세션 조회 → access 수명이 지남 */
  async function expired(name: WebScenarioName, overrides: Partial<ApiClientConfig> = {}) {
    pick(name);
    vi.useFakeTimers({ toFake: ['Date'] });
    const client = api(overrides);
    await client.start();
    await fetchSession(client);
    refreshCalls.length = 0;
    vi.setSystemTime(Date.now() + IN_USE_ACCESS_TTL_MS);
    return client;
  }

  it('만료 전에는 재발급하지 않고, 만료 뒤 요청은 401 → 재발급 → 원요청 성공', async () => {
    pick('expire-in-use');
    vi.useFakeTimers({ toFake: ['Date'] });
    const issuedAt = Date.now();
    const client = api();
    await client.start();
    vi.setSystemTime(issuedAt + IN_USE_ACCESS_TTL_MS - 1);
    await expect(fetchSession(client)).resolves.toEqual(webSessions.chiefReady);
    expect(refreshCalls).toHaveLength(1); // 시작 재발급만

    vi.setSystemTime(issuedAt + IN_USE_ACCESS_TTL_MS);
    const raw = await call('/auth/session', { method: 'GET', token: MOCK_ACCESS_TOKEN });
    await expectErrorBody(raw, 401, 'AUTH_TOKEN_EXPIRED');
    await expect(fetchSession(client)).resolves.toEqual(webSessions.chiefReady);
    expect(refreshCalls).toHaveLength(2);
  });

  it('BODY: 저장된 refresh로 재발급하고 회전된 값을 저장한다', async () => {
    pick('expire-in-use');
    vi.useFakeTimers({ toFake: ['Date'] });
    const { storage, box } = memoryStorage('stored-refresh');
    const client = api({ transport: bodyTransport(storage) });
    await client.start();
    expect(box.value).toBe('mock-refresh-1');
    vi.setSystemTime(Date.now() + IN_USE_ACCESS_TTL_MS);
    await expect(fetchSession(client)).resolves.toEqual(webSessions.chiefReady);
    expect(box.value).toBe('mock-refresh-2');
  });

  it('expire-signed-out → 로그인 만료(배너 있음)', async () => {
    const onSessionExpired = vi.fn();
    const client = await expired('expire-signed-out', { onSessionExpired });
    await expect(fetchSession(client)).rejects.toBeDefined();
    expect(onSessionExpired).toHaveBeenCalledWith({ showExpiredBanner: true });
  });

  it('expire-csrf → 거부 알림 1번, 로그아웃 안 함, 다음 요청도 먼저 재발급', async () => {
    const onRefreshRejected = vi.fn();
    const onSessionExpired = vi.fn();
    const client = await expired('expire-csrf', { onRefreshRejected, onSessionExpired });
    await expect(fetchSession(client)).rejects.toBeInstanceOf(RefreshRejectedError);
    await expect(fetchSession(client)).rejects.toBeInstanceOf(RefreshRejectedError);
    expect(onRefreshRejected).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
    // 거부 뒤에는 만료된 access를 다시 보내지 않는다 (재발급만 2번)
    expect(refreshCalls).toHaveLength(2);
  });

  it('expire-concurrent-once → 409 뒤 다시 보내 성공', async () => {
    const client = await expired('expire-concurrent-once');
    await expect(fetchSession(client)).resolves.toEqual(webSessions.chiefReady);
    expect(refreshCalls).toHaveLength(2);
  });

  it('expire-concurrent → 두 번 409면 원요청 실패, 로그아웃 안 함', async () => {
    const onSessionExpired = vi.fn();
    const client = await expired('expire-concurrent', { onSessionExpired });
    await expect(fetchSession(client)).rejects.toMatchObject({ status: 409 });
    expect(refreshCalls).toHaveLength(2);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('expire-rate-limited → 429 + Retry-After 30, 로그아웃 안 함', async () => {
    const onSessionExpired = vi.fn();
    const client = await expired('expire-rate-limited', { onSessionExpired });
    await expect(fetchSession(client)).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 30,
    });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
});

describe('시작 재발급 오류', () => {
  it('refresh-csrf → 배너 없이 로그인 화면', async () => {
    pick('refresh-csrf');
    await expect(api().start()).resolves.toEqual({
      status: 'signed-out',
      showExpiredBanner: false,
    });
  });

  it('refresh-rate-limited → 429 + Retry-After 120', async () => {
    pick('refresh-rate-limited');
    await expect(api().start()).rejects.toMatchObject({ status: 429, retryAfterSeconds: 120 });
  });

  it('refresh-concurrent → 409 두 번이면 실패', async () => {
    pick('refresh-concurrent');
    await expect(api().start()).rejects.toMatchObject({ status: 409 });
    expect(refreshCalls).toHaveLength(2);
  });

  it('refresh-timeout → TimeoutError', async () => {
    pick('refresh-timeout');
    await expect(hangingApi().start()).rejects.toBeInstanceOf(TimeoutError);
  });

  it('session-timeout → 시작은 성공, 세션 조회(쿼리 취소 신호 있음)는 TimeoutError (tester C1-4 B-3)', async () => {
    pick('session-timeout');
    const client = api();
    await expect(client.start()).resolves.toEqual({ status: 'signed-in' });
    const caller = new AbortController();
    await expect(fetchSession(hangingApi(client), caller.signal)).rejects.toBeInstanceOf(
      TimeoutError,
    );
  });
});

describe('가짜 서버 상태', () => {
  it('reset()이나 시나리오 교체로 처음 상태로 돌아간다', async () => {
    pick('signed-out');
    await login(api(), credentials);
    await expect(api().start()).resolves.toEqual({ status: 'signed-in' });
    mockState.reset();
    await expect(api().start()).resolves.toMatchObject({ status: 'signed-out' });

    await login(api(), credentials);
    pick('login-invalid'); // 다른 시나리오 객체 → 다음 요청 때 처음부터
    await expect(api().start()).resolves.toMatchObject({ status: 'signed-out' });
  });

  it('재발급 본문을 읽는 사이 로그아웃이 끝나면 로그아웃이 이긴다 (QA F2c Y-1)', async () => {
    const handlers = createMockHandlers({ getScenario: () => webScenarios['chief-ready'] });
    const run = (request: Request) => getResponse(handlers, request);
    await run(plainRequest('/auth/refresh', { body: {} })); // 로그인 상태
    const refresh = gatedRequest('/auth/refresh');
    const refreshing = run(refresh.request); // 본문을 기다리며 멈춤
    expect((await run(plainRequest('/auth/logout', { body: {} })))?.status).toBe(204);
    refresh.open();
    await expectErrorBody((await refreshing)!, 401, 'AUTH_REFRESH_INVALID');
    const session = plainRequest('/auth/session', { method: 'GET', token: MOCK_ACCESS_TOKEN });
    await expectErrorBody((await run(session))!, 401, 'AUTH_SESSION_REVOKED');
  });
});
