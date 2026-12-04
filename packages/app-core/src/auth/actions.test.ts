// 로그인·학원 전환·로그아웃 (01-auth 3.1·3.3·3.5, 화면 4.1·4.3·6장)
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createApiClient, type ApiClientConfig } from '../http/client.js';
import { ActiveAcademyChangedError, ApiError, NetworkError } from '../http/errors.js';
import { noLockRunner } from '../http/web-locks.js';
import { webSessions } from '../mocks/fixtures/session.js';
import { login, logout, switchAcademy } from './actions.js';
import { bodyTransport, type RefreshTokenStorage, type SignOutMarker } from './transport.js';

const BASE = 'http://api.test/api/v1';
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const EXPIRES = '2026-12-03T01:15:00.000Z';
const session = webSessions.chiefReady;

function client(overrides: Partial<ApiClientConfig> = {}) {
  return createApiClient({
    baseUrl: BASE,
    transport: { kind: 'COOKIE' },
    locks: noLockRunner,
    ...overrides,
  });
}

/** 셸 저장소 흉내 — 실패 횟수를 정할 수 있다 */
function memoryStorage(initial: string | null, fail: { set?: number; delete?: number } = {}) {
  const state = { value: initial, sets: 0, deletes: 0 };
  const storage: RefreshTokenStorage = {
    get: async () => state.value,
    set: async (token) => {
      state.sets += 1;
      if (state.sets <= (fail.set ?? 0)) throw new Error('keychain busy');
      state.value = token;
    },
    delete: async () => {
      state.deletes += 1;
      if (state.deletes <= (fail.delete ?? 0)) throw new Error('keychain busy');
      state.value = null;
    },
  };
  return { storage, state };
}

function errorBody(status: number, code: string) {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId: 'req-1' },
    { status },
  );
}

describe('login', () => {
  it('COOKIE: 아이디 공백을 지우고 앱 고정값을 보내며, access를 넣고 session을 돌려준다', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(`${BASE}/auth/login`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          accessToken: 'a1',
          accessTokenExpiresAt: EXPIRES,
          refreshTransport: 'COOKIE',
          refreshToken: null,
          refreshTokenExpiresAt: null,
          session,
        });
      }),
    );
    const api = client();
    await expect(
      login(api, { loginId: '  Daon_Chief ', password: ' pw ', product: 'WEB' }),
    ).resolves.toEqual(session);
    expect(bodies[0]).toEqual({
      loginId: 'Daon_Chief',
      password: ' pw ',
      product: 'WEB',
      refreshTransport: 'COOKIE',
    });
    expect(api.tokens.getAccessToken()).toBe('a1');
  });

  function bodyLoginResponse() {
    return http.post(`${BASE}/auth/login`, () =>
      HttpResponse.json({
        accessToken: 'a1',
        accessTokenExpiresAt: EXPIRES,
        refreshTransport: 'BODY',
        refreshToken: 'rt-1',
        refreshTokenExpiresAt: EXPIRES,
        session,
      }),
    );
  }

  it('BODY: refresh 저장이 한 번 실패하면 다시 저장한다 (F-3)', async () => {
    server.use(bodyLoginResponse());
    const { storage, state } = memoryStorage(null, { set: 1 });
    const onRefreshTokenSaveError = vi.fn();
    const api = client({ transport: bodyTransport(storage), onRefreshTokenSaveError });
    await login(api, { loginId: 'p', password: 'x', product: 'MOBILE' });
    expect(state).toMatchObject({ value: 'rt-1', sets: 2 });
    expect(onRefreshTokenSaveError).not.toHaveBeenCalled();
  });

  it('BODY: 두 번 실패하면 알리고 로그인은 계속한다 (사용자 문구 없음)', async () => {
    server.use(bodyLoginResponse());
    const { storage } = memoryStorage(null, { set: 2 });
    const onRefreshTokenSaveError = vi.fn();
    const api = client({ transport: bodyTransport(storage), onRefreshTokenSaveError });
    await expect(login(api, { loginId: 'p', password: 'x', product: 'MOBILE' })).resolves.toEqual(
      session,
    );
    expect(onRefreshTokenSaveError).toHaveBeenCalledTimes(1);
    expect(api.tokens.getAccessToken()).toBe('a1');
  });

  it('COOKIE 앱에 BODY 응답(토큰이 본문에 실림) → 응답 오류, 토큰을 넣지 않는다', async () => {
    server.use(bodyLoginResponse());
    const api = client();
    await expect(login(api, { loginId: 'a', password: 'b', product: 'WEB' })).rejects.toMatchObject(
      { invalidResponse: true },
    );
    expect(api.tokens.getAccessToken()).toBeNull();
  });

  it.each([
    ['200인데 본문 없음', () => new HttpResponse(null, { status: 200 })],
    ['session 깨짐', () => HttpResponse.json({ accessToken: 'a', session: { user: {} } })],
  ])('%s → 응답 오류', async (_name, resolver) => {
    server.use(http.post(`${BASE}/auth/login`, resolver));
    await expect(
      login(client(), { loginId: 'a', password: 'b', product: 'WEB' }),
    ).rejects.toMatchObject({ invalidResponse: true });
  });

  it('401은 재발급하지 않고 그대로 던진다 / 429는 retryAfterSeconds', async () => {
    let refreshes = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshes += 1;
        return errorBody(401, 'AUTH_REFRESH_INVALID');
      }),
      http.post(`${BASE}/auth/login`, () => errorBody(401, 'AUTH_INVALID_CREDENTIALS')),
    );
    const api = client();
    await expect(login(api, { loginId: 'a', password: 'b', product: 'WEB' })).rejects.toMatchObject(
      { status: 401, code: 'AUTH_INVALID_CREDENTIALS' },
    );
    expect(refreshes).toBe(0);

    server.use(
      http.post(`${BASE}/auth/login`, () =>
        HttpResponse.json(
          { status: 429, code: 'RATE_LIMITED', message: 'x', requestId: 'r' },
          { status: 429, headers: { 'Retry-After': '900' } },
        ),
      ),
    );
    await expect(login(api, { loginId: 'a', password: 'b', product: 'WEB' })).rejects.toMatchObject(
      { code: 'RATE_LIMITED', retryAfterSeconds: 900 },
    );
  });
});

describe('switchAcademy', () => {
  it('academyId를 보내고 access를 바꾼 뒤 새 session을 돌려준다', async () => {
    let sent: unknown = null;
    server.use(
      http.post(`${BASE}/auth/switch-academy`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          accessToken: 'switched',
          accessTokenExpiresAt: EXPIRES,
          session: webSessions.teacherReady,
        });
      }),
    );
    const api = client();
    api.tokens.setAccessToken('before');
    await expect(switchAcademy(api, 7)).resolves.toEqual(webSessions.teacherReady);
    expect(sent).toEqual({ academyId: 7 });
    expect(api.tokens.getAccessToken()).toBe('switched');
  });

  it.each([
    [404, 'NOT_FOUND'],
    [409, 'ACADEMY_NOT_SELECTABLE'],
    [500, 'INTERNAL_ERROR'],
  ])('%i %s → 그대로 던지고 토큰은 그대로', async (status, code) => {
    server.use(http.post(`${BASE}/auth/switch-academy`, () => errorBody(status, code)));
    const api = client();
    api.tokens.setAccessToken('before');
    await expect(switchAcademy(api, 7)).rejects.toMatchObject({ status, code });
    expect(api.tokens.getAccessToken()).toBe('before');
  });

  it('200인데 session이 깨졌으면 응답 오류, 토큰을 바꾸지 않는다', async () => {
    server.use(
      http.post(`${BASE}/auth/switch-academy`, () =>
        HttpResponse.json({ accessToken: 'x', accessTokenExpiresAt: EXPIRES, session: null }),
      ),
    );
    const api = client();
    api.tokens.setAccessToken('before');
    await expect(switchAcademy(api, 7)).rejects.toMatchObject({ invalidResponse: true });
    expect(api.tokens.getAccessToken()).toBe('before');
  });
});

describe('logout — 웹·셸 밖 (COOKIE)', () => {
  it.each([
    ['204', () => new HttpResponse(null, { status: 204 })],
    ['401(이미 풀림) = 성공', () => errorBody(401, 'AUTH_REQUIRED')],
  ])('%s → 토큰을 지운다', async (_name, resolver) => {
    let body: unknown = 'none';
    server.use(
      http.post(`${BASE}/auth/logout`, async ({ request }) => {
        body = await request.json();
        return resolver();
      }),
    );
    const api = client();
    api.tokens.setAccessToken('a');
    await expect(logout(api)).resolves.toBeUndefined();
    expect(body).toEqual({});
    expect(api.tokens.getAccessToken()).toBeNull();
  });

  it.each([
    ['5xx', () => errorBody(500, 'INTERNAL_ERROR'), ApiError],
    ['403 CSRF', () => errorBody(403, 'CSRF_REJECTED'), ApiError],
    ['네트워크', () => HttpResponse.error(), NetworkError],
  ])('실패(%s) → 로그인 상태를 유지하고 던진다 (화면 6장)', async (_name, resolver, type) => {
    server.use(http.post(`${BASE}/auth/logout`, resolver));
    const api = client();
    api.tokens.setAccessToken('a');
    await expect(logout(api)).rejects.toBeInstanceOf(type);
    expect(api.tokens.getAccessToken()).toBe('a');
  });
});

describe('logout — 셸 (BODY)', () => {
  it('저장된 refresh를 본문으로 보내고 access·저장소를 지운다', async () => {
    let body: unknown = null;
    server.use(
      http.post(`${BASE}/auth/logout`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { storage, state } = memoryStorage('rt-1');
    const api = client({ transport: bodyTransport(storage) });
    api.tokens.setAccessToken('a');
    await logout(api);
    expect(body).toEqual({ refreshToken: 'rt-1' });
    expect(state.value).toBeNull();
    expect(api.tokens.getAccessToken()).toBeNull();
  });

  it.each([
    ['5xx', () => errorBody(500, 'INTERNAL_ERROR')],
    ['네트워크', () => HttpResponse.error()],
  ])('서버 실패(%s)여도 로그아웃 처리한다 (던지지 않음)', async (_name, resolver) => {
    server.use(http.post(`${BASE}/auth/logout`, resolver));
    const { storage, state } = memoryStorage('rt-1');
    const api = client({ transport: bodyTransport(storage) });
    api.tokens.setAccessToken('a');
    await expect(logout(api)).resolves.toBeUndefined();
    expect(state.value).toBeNull();
    expect(api.tokens.getAccessToken()).toBeNull();
  });

  it('저장소 읽기 실패 → 빈 본문으로 보낸다(서버가 Bearer sid로 찾음)', async () => {
    let body: unknown = null;
    server.use(
      http.post(`${BASE}/auth/logout`, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { storage } = memoryStorage('rt-1');
    storage.get = async () => {
      throw new Error('bridge timeout');
    };
    await logout(client({ transport: bodyTransport(storage) }));
    expect(body).toEqual({});
  });

  it.each([
    [1, 0],
    [2, 1],
  ])('저장소 삭제 %i번 실패 → 1번 더 시도, 알림 %i번 (F2 Q4)', async (failures, alerts) => {
    server.use(http.post(`${BASE}/auth/logout`, () => new HttpResponse(null, { status: 204 })));
    const { storage, state } = memoryStorage('rt-1', { delete: failures });
    const onRefreshTokenDeleteError = vi.fn();
    const api = client({ transport: bodyTransport(storage), onRefreshTokenDeleteError });
    await expect(logout(api)).resolves.toBeUndefined();
    expect(state.deletes).toBe(2);
    expect(onRefreshTokenDeleteError).toHaveBeenCalledTimes(alerts);
  });
});

/** 응답을 붙잡아 두는 문 — 동시 진행 순서를 정할 때 */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** 일어나면 안 되는 요청이 서버에 닿을 시간 (MSW 처리는 마이크로태스크 몇 개보다 길다) */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

function refreshBody(kind: 'BODY' | 'COOKIE') {
  return kind === 'BODY'
    ? {
        accessToken: 'NEW',
        accessTokenExpiresAt: EXPIRES,
        refreshTransport: 'BODY',
        refreshToken: 'rt-NEW',
        refreshTokenExpiresAt: EXPIRES,
        activeAcademyId: null,
      }
    : {
        accessToken: 'NEW',
        accessTokenExpiresAt: EXPIRES,
        refreshTransport: 'COOKIE',
        refreshToken: null,
        refreshTokenExpiresAt: null,
        activeAcademyId: null,
      };
}

describe('동시 진행 (QA F2a Y-1·Y-2·Y-3)', () => {
  it.each(['BODY', 'COOKIE'] as const)(
    '%s: 재발급 진행 중 로그아웃 → 재발급 결과를 버려 access·저장소가 되살아나지 않고, 원요청은 다시 보내지 않으며 L-S8 알림도 없다',
    async (kind) => {
      const wait = gate();
      const order: string[] = [];
      server.use(
        http.get(`${BASE}/probe`, () => {
          order.push('probe');
          return errorBody(401, 'AUTH_TOKEN_EXPIRED');
        }),
        http.post(`${BASE}/auth/refresh`, async () => {
          order.push('refresh');
          await wait.opened;
          return HttpResponse.json(refreshBody(kind));
        }),
        http.post(`${BASE}/auth/logout`, () => {
          order.push('logout');
          return new HttpResponse(null, { status: 204 });
        }),
      );
      const { storage, state } = memoryStorage('rt-1');
      const onSessionExpired = vi.fn();
      const api = client({
        transport: kind === 'BODY' ? bodyTransport(storage) : { kind: 'COOKIE' },
        onSessionExpired,
      });
      api.tokens.setAccessToken('old');

      const probe = api.get('/probe').catch((e: unknown) => e);
      await vi.waitFor(() => expect(order).toContain('refresh'));
      const signingOut = logout(api);
      wait.open();
      await signingOut;

      expect(await probe).toMatchObject({ status: 401 });
      expect(order).toEqual(['probe', 'refresh', 'logout']);
      expect(api.tokens.getAccessToken()).toBeNull();
      if (kind === 'BODY') expect(state.value).toBeNull();
      expect(onSessionExpired).not.toHaveBeenCalled();
    },
  );

  it('전환 전에 보낸 요청이 전환 뒤 401을 받으면 새 학원 토큰으로 다시 보내지 않는다 (Y-2)', async () => {
    const wait = gate();
    const auths: (string | null)[] = [];
    server.use(
      http.post(`${BASE}/notices`, async ({ request }) => {
        auths.push(request.headers.get('Authorization'));
        await wait.opened;
        return errorBody(401, 'AUTH_TOKEN_EXPIRED');
      }),
      http.post(`${BASE}/auth/switch-academy`, () =>
        HttpResponse.json({
          accessToken: 'T7',
          accessTokenExpiresAt: EXPIRES,
          session: webSessions.teacherReady,
        }),
      ),
    );
    const api = client();
    api.tokens.setAccessToken('T3');

    const post = api.post('/notices', { title: 'x' }).catch((e: unknown) => e);
    await vi.waitFor(() => expect(auths).toHaveLength(1));
    await switchAcademy(api, 7);
    wait.open();

    const error = await post;
    expect(error).toBeInstanceOf(ActiveAcademyChangedError);
    expect(error).toMatchObject({ activeAcademyId: 7 });
    expect(auths).toEqual(['Bearer T3']);
  });

  it.each(['BODY', 'COOKIE'] as const)(
    '%s: 재발급 진행 중 학원 전환 → 늦게 온 옛 학원 access로 전환 토큰을 덮지 않고, 회전된 refresh는 저장한다 (agy High)',
    async (kind) => {
      const wait = gate();
      const order: string[] = [];
      server.use(
        http.get(`${BASE}/probe`, () => {
          order.push('probe');
          return errorBody(401, 'AUTH_TOKEN_EXPIRED');
        }),
        http.post(`${BASE}/auth/refresh`, async () => {
          order.push('refresh');
          await wait.opened;
          return HttpResponse.json({
            ...refreshBody(kind),
            accessToken: 'T3-NEW',
            activeAcademyId: 3,
          });
        }),
        http.post(`${BASE}/auth/switch-academy`, () =>
          HttpResponse.json({
            accessToken: 'T7',
            accessTokenExpiresAt: EXPIRES,
            session: webSessions.teacherReady,
          }),
        ),
      );
      const { storage, state } = memoryStorage('rt-1');
      const onActiveAcademyChanged = vi.fn();
      const api = client({
        transport: kind === 'BODY' ? bodyTransport(storage) : { kind: 'COOKIE' },
        getActiveAcademyId: () => 3,
        onActiveAcademyChanged,
      });
      api.tokens.setAccessToken('T3');

      const probe = api.get('/probe').catch((e: unknown) => e);
      await vi.waitFor(() => expect(order).toContain('refresh'));
      await switchAcademy(api, 7);
      wait.open();

      expect(await probe).toBeInstanceOf(ActiveAcademyChangedError);
      expect(api.tokens.getAccessToken()).toBe('T7');
      expect(onActiveAcademyChanged).not.toHaveBeenCalled();
      expect(order).toEqual(['probe', 'refresh']);
      if (kind === 'BODY') expect(state.value).toBe('rt-NEW'); // 같은 세션 회전 — 옛 값은 이미 쓴 것
    },
  );

  it.each([
    ['200', 200],
    ['409 뒤 대기 중', 409],
    ['401', 401], // 옛 세션 401이 시작 결과를 만료 배너로 만들지 않는다 (M2-2)
  ])(
    'BODY: 시작 재발급(옛 세션)이 %s일 때 로그인 → 옛 세션 토큰이 새 로그인 access·refresh를 덮지 않는다 (agy High)',
    async (_name, refreshStatus) => {
      const wait = gate();
      const calls = { refresh: 0 };
      server.use(
        http.post(`${BASE}/auth/refresh`, async () => {
          calls.refresh += 1;
          await wait.opened;
          if (refreshStatus === 401) return errorBody(401, 'AUTH_REFRESH_INVALID');
          return refreshStatus === 409
            ? errorBody(409, 'AUTH_REFRESH_CONCURRENT')
            : HttpResponse.json(refreshBody('BODY'));
        }),
        http.post(`${BASE}/auth/login`, () =>
          HttpResponse.json({
            accessToken: 'a-login',
            accessTokenExpiresAt: EXPIRES,
            refreshTransport: 'BODY',
            refreshToken: 'rt-login',
            refreshTokenExpiresAt: EXPIRES,
            session,
          }),
        ),
      );
      const { storage, state } = memoryStorage('rt-old');
      const api = client({ transport: bodyTransport(storage), concurrentRetryDelayMs: 0 });

      const starting = api.start();
      await vi.waitFor(() => expect(calls.refresh).toBe(1));
      const signingIn = login(api, { loginId: 'p', password: 'x', product: 'MOBILE' });
      await settle(); // 로그인이 먼저 나갈 수 있는 시간을 준 뒤 옛 재발급 응답을 보낸다
      wait.open();
      await signingIn;

      await expect(starting).resolves.toEqual({ status: 'signed-out', showExpiredBanner: false });
      expect(calls.refresh).toBe(1); // 409 뒤 옛 세션 refresh로 다시 보내지 않는다
      expect(api.tokens.getAccessToken()).toBe('a-login');
      expect(state.value).toBe('rt-login');
    },
  );

  it('COOKIE 로그아웃이 200 + 깨진 본문이어도 성공으로 본다', async () => {
    server.use(http.post(`${BASE}/auth/logout`, () => new HttpResponse('<html>', { status: 200 })));
    const api = client();
    api.tokens.setAccessToken('a');
    await expect(logout(api)).resolves.toBeUndefined();
    expect(api.tokens.getAccessToken()).toBeNull();
  });

  it('로그인 BODY: refresh 저장이 access 설정보다 먼저다 (저장 중 access는 비어 있음)', async () => {
    server.use(
      http.post(`${BASE}/auth/login`, () =>
        HttpResponse.json({
          accessToken: 'a1',
          accessTokenExpiresAt: EXPIRES,
          refreshTransport: 'BODY',
          refreshToken: 'rt-1',
          refreshTokenExpiresAt: EXPIRES,
          session,
        }),
      ),
    );
    const { storage } = memoryStorage(null);
    let accessDuringSave: string | null = 'not-called';
    const api = client({
      transport: bodyTransport({
        ...storage,
        set: async () => {
          accessDuringSave = api.tokens.getAccessToken();
        },
      }),
    });
    await login(api, { loginId: 'p', password: 'x', product: 'MOBILE' });
    expect(accessDuringSave).toBeNull();
    expect(api.tokens.getAccessToken()).toBe('a1');
  });
});

describe('동시 진행 — agy 재리뷰 (Gemini Medium·M2-1~4·L2-5)', () => {
  const loginJson = () =>
    HttpResponse.json({
      accessToken: 'a-login',
      accessTokenExpiresAt: EXPIRES,
      refreshTransport: 'COOKIE',
      refreshToken: null,
      refreshTokenExpiresAt: null,
      session,
    });
  const switchJson = () =>
    HttpResponse.json({
      accessToken: 'T7',
      accessTokenExpiresAt: EXPIRES,
      session: webSessions.teacherReady,
    });
  const signIn = (api: ReturnType<typeof client>) =>
    login(api, { loginId: 'c', password: 'x', product: 'WEB' });

  it.each(['전환', '로그인'] as const)(
    '재발급 뒤 다시 보낸 요청이 응답 전에 %s되고 401 → expire 없이 끝나고 새 토큰을 지우지 않는다',
    async (what) => {
      const wait = gate();
      let probes = 0;
      server.use(
        http.get(`${BASE}/probe`, async () => {
          probes += 1;
          if (probes === 2) await wait.opened;
          return errorBody(401, 'AUTH_TOKEN_EXPIRED');
        }),
        http.post(`${BASE}/auth/refresh`, () => HttpResponse.json(refreshBody('COOKIE'))),
        http.post(`${BASE}/auth/switch-academy`, switchJson),
        http.post(`${BASE}/auth/login`, loginJson),
      );
      const onSessionExpired = vi.fn();
      const api = client({ onSessionExpired });
      api.tokens.setAccessToken('T3');

      const probe = api.get('/probe').catch((e: unknown) => e);
      await vi.waitFor(() => expect(probes).toBe(2));
      if (what === '전환') await switchAcademy(api, 7);
      else await signIn(api);
      wait.open();

      const error = await probe;
      if (what === '전환') expect(error).toBeInstanceOf(ActiveAcademyChangedError);
      else expect(error).toMatchObject({ status: 401 });
      expect(onSessionExpired).not.toHaveBeenCalled();
      expect(api.tokens.getAccessToken()).toBe(what === '전환' ? 'T7' : 'a-login');
    },
  );

  it('COOKIE: 진행 중 재발급이 있으면 로그인 요청은 그 재발급이 끝난 뒤 나가고, 옛 세션 401은 만료로 보내지 않는다 (M2-2·M2-3)', async () => {
    const wait = gate();
    const order: string[] = [];
    server.use(
      http.get(`${BASE}/probe`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
      http.post(`${BASE}/auth/refresh`, async () => {
        order.push('refresh');
        await wait.opened;
        order.push('refresh-done');
        return errorBody(401, 'AUTH_REFRESH_INVALID');
      }),
      http.post(`${BASE}/auth/login`, () => {
        order.push('login');
        return loginJson();
      }),
    );
    const onSessionExpired = vi.fn();
    const api = client({ onSessionExpired });
    api.tokens.setAccessToken('old');

    const probe = api.get('/probe').catch((e: unknown) => e);
    await vi.waitFor(() => expect(order).toContain('refresh'));
    const signingIn = signIn(api);
    await settle();
    wait.open();
    await signingIn;

    expect(order).toEqual(['refresh', 'refresh-done', 'login']);
    expect(await probe).toMatchObject({ status: 401 });
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(api.tokens.getAccessToken()).toBe('a-login');
  });

  it('로그인 진행 중 401을 받은 요청은 새 재발급을 시작하지 않고 알림 없이 끝난다 (M2-1)', async () => {
    const wait = gate();
    const calls = { refresh: 0, login: 0 };
    server.use(
      http.get(`${BASE}/probe`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
      http.post(`${BASE}/auth/refresh`, () => {
        calls.refresh += 1;
        return errorBody(401, 'AUTH_REFRESH_INVALID');
      }),
      http.post(`${BASE}/auth/login`, async () => {
        calls.login += 1;
        await wait.opened;
        return loginJson();
      }),
    );
    const onSessionExpired = vi.fn();
    const api = client({ onSessionExpired });
    const signingIn = signIn(api);
    await vi.waitFor(() => expect(calls.login).toBe(1));

    await expect(api.get('/probe')).rejects.toMatchObject({ status: 401 });
    wait.open();
    await signingIn;
    expect(calls.refresh).toBe(0);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(api.tokens.getAccessToken()).toBe('a-login');
  });

  it('로그아웃 진행 중 새 요청은 보내지 않고, 그 전에 보낸 전환 응답은 토큰을 되살리지 않는다 (M2-4)', async () => {
    const logoutWait = gate();
    const switchWait = gate();
    const calls = { probe: 0, logout: 0, switch: 0 };
    server.use(
      http.get(`${BASE}/probe`, () => {
        calls.probe += 1;
        return HttpResponse.json({});
      }),
      http.post(`${BASE}/auth/switch-academy`, async () => {
        calls.switch += 1;
        await switchWait.opened;
        return switchJson();
      }),
      http.post(`${BASE}/auth/logout`, async () => {
        calls.logout += 1;
        await logoutWait.opened;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const api = client();
    api.tokens.setAccessToken('T3');

    const switching = switchAcademy(api, 7).catch((e: unknown) => e);
    await vi.waitFor(() => expect(calls.switch).toBe(1));
    const signingOut = logout(api);
    await vi.waitFor(() => expect(calls.logout).toBe(1));
    await expect(api.get('/probe')).rejects.toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    logoutWait.open();
    await signingOut;
    switchWait.open();

    expect(await switching).toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    expect(calls.probe).toBe(0);
    expect(api.tokens.getAccessToken()).toBeNull();
    // 로그아웃이 끝나면 막기가 풀린다
    await expect(api.get('/probe')).resolves.toEqual({});
  });

  it('전환 뒤 앱 학원 값이 아직 옛 값이어도 재발급 본문은 전환한 학원을 보낸다 (L2-5)', async () => {
    const sent: unknown[] = [];
    server.use(
      http.post(`${BASE}/auth/switch-academy`, switchJson),
      http.get(`${BASE}/probe`, ({ request }) =>
        request.headers.get('Authorization') === 'Bearer NEW'
          ? HttpResponse.json({})
          : errorBody(401, 'AUTH_TOKEN_EXPIRED'),
      ),
      http.post(`${BASE}/auth/refresh`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ ...refreshBody('COOKIE'), activeAcademyId: 7 });
      }),
    );
    const api = client({ getActiveAcademyId: () => 3 });
    api.tokens.setAccessToken('T3');
    await switchAcademy(api, 7);
    await api.get('/probe');
    expect(sent).toEqual([{ academyId: 7 }]);
  });
});

describe('셸 로그아웃 삭제 실패 표시 (사용자 결정 S-2)', () => {
  function memoryMarker(failSet = false) {
    const m = { value: false, sets: 0 };
    const marker: SignOutMarker = {
      set: () => {
        m.sets += 1;
        if (failSet) throw new Error('quota');
        m.value = true;
      },
      isSet: () => m.value,
      clear: () => {
        m.value = false;
      },
    };
    return { marker, m };
  }

  function useLogoutAndCountRefresh() {
    const calls = { refresh: 0 };
    server.use(
      http.post(`${BASE}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
      http.post(`${BASE}/auth/refresh`, () => {
        calls.refresh += 1;
        return HttpResponse.json(refreshBody('BODY'));
      }),
    );
    return calls;
  }

  it('삭제 2번 실패 → 표시를 남기고, 다음 시작은 그 refresh를 쓰지 않고 지운 뒤 배너 없이 로그인 화면', async () => {
    const calls = useLogoutAndCountRefresh();
    const { storage, state } = memoryStorage('rt-1', { delete: 2 });
    const { marker, m } = memoryMarker();
    const api = client({ transport: bodyTransport(storage, marker) });
    api.tokens.setAccessToken('a');
    await logout(api);
    expect(state.value).toBe('rt-1');
    expect(m.value).toBe(true);

    // 앱 다시 실행 (새 클라이언트, 같은 저장소·표시)
    const next = client({ transport: bodyTransport(storage, marker) });
    await expect(next.start()).resolves.toEqual({ status: 'signed-out', showExpiredBanner: false });
    expect(calls.refresh).toBe(0);
    expect(state.value).toBeNull();
    expect(m.value).toBe(false);
  });

  it('다음 시작 때 삭제도 실패하면 표시를 유지하고, 그래도 refresh를 쓰지 않는다', async () => {
    const calls = useLogoutAndCountRefresh();
    const { storage } = memoryStorage('rt-1', { delete: 4 });
    const { marker, m } = memoryMarker();
    await logout(client({ transport: bodyTransport(storage, marker) }));
    const next = client({ transport: bodyTransport(storage, marker) });
    await expect(next.start()).resolves.toMatchObject({ status: 'signed-out' });
    expect(calls.refresh).toBe(0);
    expect(m.value).toBe(true);
  });

  it('알림 콜백이 던져도 표시를 먼저 세우고 로그아웃은 던지지 않는다 (L2-1)', async () => {
    useLogoutAndCountRefresh();
    const { storage } = memoryStorage('rt-1', { delete: 2 });
    const { marker, m } = memoryMarker();
    const onRefreshTokenDeleteError = vi.fn(() => {
      throw new Error('logger down');
    });
    const api = client({ transport: bodyTransport(storage, marker), onRefreshTokenDeleteError });
    await expect(logout(api)).resolves.toBeUndefined();
    expect(onRefreshTokenDeleteError).toHaveBeenCalledTimes(1);
    expect(m.value).toBe(true);
  });

  it('표시 저장까지 실패해도(한계) 로그아웃은 던지지 않고 끝난다', async () => {
    useLogoutAndCountRefresh();
    const { storage } = memoryStorage('rt-1', { delete: 2 });
    const { marker, m } = memoryMarker(true);
    await expect(logout(client({ transport: bodyTransport(storage, marker) }))).resolves.toBe(
      undefined,
    );
    expect(m.sets).toBe(1);
  });

  it.each([
    ['저장 성공 → 표시를 지운다', 0, false],
    ['저장 2번 실패 → 표시가 없었어도 세운다(남은 옛 값을 다음 시작 때 쓰지 않음, L2-3)', 2, true],
  ])('로그인 BODY: %s', async (_name, setFailures, markerAfter) => {
    server.use(
      http.post(`${BASE}/auth/login`, () =>
        HttpResponse.json({
          accessToken: 'a1',
          accessTokenExpiresAt: EXPIRES,
          refreshTransport: 'BODY',
          refreshToken: 'rt-1',
          refreshTokenExpiresAt: EXPIRES,
          session,
        }),
      ),
    );
    const { storage } = memoryStorage(null, { set: setFailures });
    const { marker, m } = memoryMarker();
    m.value = !markerAfter;
    await login(client({ transport: bodyTransport(storage, marker) }), {
      loginId: 'p',
      password: 'x',
      product: 'MOBILE',
    });
    expect(m.value).toBe(markerAfter);
  });
});
