// HTTP 래퍼·재발급 단일화 (0-5 계획 8.1 app-core 단위 테스트 목록)
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SessionResponseSchema } from '@academy/shared';
import { z } from 'zod';

import { bodyTransport, cookieTransport, type RefreshTokenStorage } from '../auth/transport.js';
import { webSessions } from '../mocks/fixtures/session.js';
import { createApiClient, type ApiClientConfig } from './client.js';
import {
  ActiveAcademyChangedError,
  ApiError,
  NetworkError,
  RefreshRejectedError,
  TimeoutError,
  displayRequestId,
  isForbiddenError,
  isRetryableError,
  parseRetryAfter,
} from './errors.js';
import { createLockRunner, noLockRunner, type LockRunner } from './web-locks.js';

const BASE = 'http://api.test/api/v1';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function errorBody(status: number, code: string, requestId = 'req-1') {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId },
    { status, headers: { 'X-Request-Id': requestId } },
  );
}

function client(overrides: Partial<ApiClientConfig> = {}) {
  return createApiClient({
    baseUrl: BASE,
    transport: cookieTransport,
    locks: noLockRunner,
    concurrentRetryDelayMs: 10,
    ...overrides,
  });
}

const ACCESS_EXPIRES = '2026-12-03T01:15:00.000Z';

/** COOKIE 재발급 응답 본문 (01-auth 3.2 — refresh 필드는 null) */
function cookieRefresh(accessToken: string, extra: Record<string, unknown> = {}) {
  return {
    accessToken,
    accessTokenExpiresAt: ACCESS_EXPIRES,
    refreshTransport: 'COOKIE',
    refreshToken: null,
    refreshTokenExpiresAt: null,
    activeAcademyId: null,
    ...extra,
  };
}

/** BODY 재발급 응답 본문 (셸 — 회전된 refresh 포함) */
function bodyRefresh(accessToken: string, refreshToken: string) {
  return {
    accessToken,
    accessTokenExpiresAt: ACCESS_EXPIRES,
    refreshTransport: 'BODY',
    refreshToken,
    refreshTokenExpiresAt: '2027-02-01T00:00:00.000Z',
    activeAcademyId: null,
  };
}

/** 재발급 성공 핸들러 — 호출 수를 센다. 발급하는 access 토큰은 `token-<n>` */
function refreshOk(
  counter: { count: number; bodies: unknown[] },
  extra: Record<string, unknown> = {},
) {
  return http.post(`${BASE}/auth/refresh`, async ({ request }) => {
    counter.count += 1;
    counter.bodies.push(await request.json().catch(() => null));
    return HttpResponse.json(cookieRefresh(`token-${counter.count}`, extra));
  });
}

describe('401 재발급 단일화', () => {
  it('동시 요청 3개가 401 → 재발급은 1번, 원요청은 각각 1번만 다시 보낸다', async () => {
    const refresh = { count: 0, bodies: [] as unknown[] };
    const hits: Record<string, number> = {};
    server.use(
      refreshOk(refresh),
      http.get(`${BASE}/items/:id`, ({ request, params }) => {
        const id = String(params.id);
        hits[id] = (hits[id] ?? 0) + 1;
        if (request.headers.get('Authorization') !== 'Bearer token-1') {
          return errorBody(401, 'AUTH_TOKEN_EXPIRED');
        }
        return HttpResponse.json({ id });
      }),
    );
    const api = client();
    api.tokens.setAccessToken('expired-token');

    const results = await Promise.all(['a', 'b', 'c'].map((id) => api.get(`/items/${id}`)));

    expect(results).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    expect(refresh.count).toBe(1);
    expect(hits).toEqual({ a: 2, b: 2, c: 2 });
  });

  it('재발급 본문에 현재 활성 학원 ID를 넣는다 (00-common 2.4)', async () => {
    const refresh = { count: 0, bodies: [] as unknown[] };
    server.use(refreshOk(refresh));
    const api = client({ getActiveAcademyId: () => 3 });
    await api.start();
    expect(refresh.bodies[0]).toEqual({ academyId: 3 });
  });

  it('활성 학원을 모르면 academyId 없이 빈 객체를 JSON으로 보낸다 (CSRF — Content-Type json)', async () => {
    let contentType: string | null = null;
    server.use(
      http.post(`${BASE}/auth/refresh`, async ({ request }) => {
        contentType = request.headers.get('Content-Type');
        expect(await request.json()).toEqual({});
        return HttpResponse.json(cookieRefresh('t'));
      }),
    );
    await client().start();
    expect(contentType).toBe('application/json');
  });

  it('/auth/* 요청만 credentials: include (refresh 쿠키)', async () => {
    const seen: RequestCredentials[] = [];
    const fetchSpy: typeof fetch = async (input, init) => {
      seen.push(init?.credentials ?? 'same-origin');
      return globalThis.fetch(input, init);
    };
    server.use(
      refreshOk({ count: 0, bodies: [] }),
      http.get(`${BASE}/items`, () => HttpResponse.json({ ok: true })),
    );
    const api = client({ fetch: fetchSpy });
    await api.start();
    await api.get('/items');
    expect(seen).toEqual(['include', 'same-origin']);
  });

  it('재발급이 401 → 토큰을 지우고 onSessionExpired를 한 번만 부른다 (사용 중 → 배너)', async () => {
    const onSessionExpired = vi.fn();
    let refreshCount = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCount += 1;
        // 첫 재발급(시작)은 성공, 두 번째(사용 중)는 만료
        return refreshCount === 1
          ? HttpResponse.json(cookieRefresh('token-1'))
          : errorBody(401, 'AUTH_REFRESH_INVALID');
      }),
      http.get(`${BASE}/items/:id`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
    );
    const api = client({ onSessionExpired });
    await api.start();

    const results = await Promise.allSettled([api.get('/items/1'), api.get('/items/2')]);

    expect(results.every((r) => r.status === 'rejected')).toBe(true);
    const reason = (results[0] as PromiseRejectedResult).reason as ApiError;
    expect(reason).toBeInstanceOf(ApiError);
    expect(reason.status).toBe(401);
    expect(api.tokens.getAccessToken()).toBeNull();
    expect(refreshCount).toBe(2);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledWith({ showExpiredBanner: true });
  });

  it('이 페이지에서 로그인한 적이 없으면 배너 없이 로그인 화면으로 (showExpiredBanner: false)', async () => {
    const onSessionExpired = vi.fn();
    server.use(
      http.post(`${BASE}/auth/refresh`, () => errorBody(401, 'AUTH_REFRESH_INVALID')),
      http.get(`${BASE}/items`, () => errorBody(401, 'AUTH_REQUIRED')),
    );
    await expect(client({ onSessionExpired }).get('/items')).rejects.toBeInstanceOf(ApiError);
    expect(onSessionExpired).toHaveBeenCalledWith({ showExpiredBanner: false });
  });

  it('재발급 409 AUTH_REFRESH_CONCURRENT → 잠깐 뒤 1번 더 시도해 성공한다', async () => {
    let attempts = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        attempts += 1;
        return attempts === 1
          ? errorBody(409, 'AUTH_REFRESH_CONCURRENT')
          : HttpResponse.json(cookieRefresh('token-2'));
      }),
    );
    const api = client({ concurrentRetryDelayMs: 50 });
    const started = Date.now();
    await expect(api.start()).resolves.toEqual({ status: 'signed-in' });
    expect(attempts).toBe(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
    expect(api.tokens.getAccessToken()).toBe('token-2');
  });

  it('재발급 409가 두 번이면 더 시도하지 않고 오류를 던진다 (무한 반복 없음)', async () => {
    let attempts = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        attempts += 1;
        return errorBody(409, 'AUTH_REFRESH_CONCURRENT');
      }),
    );
    await expect(client().start()).rejects.toMatchObject({ code: 'AUTH_REFRESH_CONCURRENT' });
    expect(attempts).toBe(2);
  });

  it('재발급 후 다시 보낸 요청도 401 → 또 재발급하지 않고 로그인 만료로 끝낸다', async () => {
    const refresh = { count: 0, bodies: [] as unknown[] };
    const onSessionExpired = vi.fn();
    let hits = 0;
    server.use(
      refreshOk(refresh),
      http.get(`${BASE}/items`, () => {
        hits += 1;
        return errorBody(401, 'AUTH_SESSION_REVOKED');
      }),
    );
    const api = client({ onSessionExpired });
    api.tokens.setAccessToken('old');
    await expect(api.get('/items')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_SESSION_REVOKED',
    });
    expect(refresh.count).toBe(1);
    expect(hits).toBe(2);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(api.tokens.getAccessToken()).toBeNull();
  });

  it('/auth/login·refresh·logout의 401은 재발급하지 않는다', async () => {
    const refresh = { count: 0, bodies: [] as unknown[] };
    server.use(
      refreshOk(refresh),
      http.post(`${BASE}/auth/login`, () => errorBody(401, 'AUTH_INVALID_CREDENTIALS')),
    );
    await expect(client().post('/auth/login', { loginId: 'a' })).rejects.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
    });
    expect(refresh.count).toBe(0);
  });

  it('재발급 중 네트워크 오류는 로그인 만료가 아니다 (L-S7 — 토큰·세션 유지 처리 안 함)', async () => {
    const onSessionExpired = vi.fn();
    server.use(
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.error()),
      http.get(`${BASE}/items`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
    );
    const api = client({ onSessionExpired });
    api.tokens.setAccessToken('old');
    await expect(api.get('/items')).rejects.toBeInstanceOf(NetworkError);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('재발급은 Web Locks 실행기 안에서 "auth-refresh" 이름으로 돈다 (탭 사이 직렬화)', async () => {
    const names: string[] = [];
    const locks: LockRunner = {
      run: (name, task) => {
        names.push(name);
        return task();
      },
    };
    server.use(refreshOk({ count: 0, bodies: [] }));
    await client({ locks }).start();
    expect(names).toEqual(['auth-refresh']);
  });
});

describe('앱 시작 (start)', () => {
  it('웹(COOKIE) 시작 재발급 401 → 로그인 화면, 배너 없음 (쿠키 만료·처음 방문 구분 불가)', async () => {
    server.use(http.post(`${BASE}/auth/refresh`, () => errorBody(401, 'AUTH_REFRESH_INVALID')));
    await expect(client().start()).resolves.toEqual({
      status: 'signed-out',
      showExpiredBanner: false,
    });
  });

  it('메모리 토큰이 있으면 재발급하지 않는다', async () => {
    const api = client();
    api.tokens.setAccessToken('t');
    await expect(api.start()).resolves.toEqual({ status: 'signed-in' });
  });

  it('시작 재발급 5xx는 throw (L-S3a — 로그인 만료 아님)', async () => {
    server.use(http.post(`${BASE}/auth/refresh`, () => errorBody(500, 'INTERNAL_ERROR')));
    await expect(client().start()).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
  });
});

describe('셸 BODY 전송 (secureStore)', () => {
  function memoryStorage(initial: string | null) {
    const log: string[] = [];
    let value = initial;
    const storage: RefreshTokenStorage = {
      get: async () => {
        log.push('get');
        return value;
      },
      set: async (token) => {
        log.push(`set:${token}`);
        value = token;
      },
      delete: async () => {
        log.push('delete');
        value = null;
      },
    };
    return { storage, log, current: () => value };
  }

  it('저장된 refresh를 본문으로 보내고, 응답의 새 refresh를 access 토큰보다 먼저 저장한다', async () => {
    const { storage, log, current } = memoryStorage('stored-1');
    let sentBody: unknown = null;
    server.use(
      http.post(`${BASE}/auth/refresh`, async ({ request }) => {
        sentBody = await request.json();
        log.push('server');
        return HttpResponse.json(bodyRefresh('access-new', 'stored-2'));
      }),
    );
    const api = client({ transport: bodyTransport(storage) });
    const setAccess = vi.spyOn(api.tokens, 'setAccessToken');
    setAccess.mockImplementation((token) => {
      log.push(`access:${token}`);
    });

    await api.start();

    expect(sentBody).toEqual({ refreshToken: 'stored-1' });
    expect(log).toEqual(['get', 'server', 'set:stored-2', 'access:access-new']);
    expect(current()).toBe('stored-2');
  });

  it('저장된 refresh가 있었는데 401 → 저장소를 비우고 배너를 보인다', async () => {
    const { storage, current } = memoryStorage('stored-old');
    server.use(http.post(`${BASE}/auth/refresh`, () => errorBody(401, 'AUTH_REFRESH_REUSED')));
    await expect(client({ transport: bodyTransport(storage) }).start()).resolves.toEqual({
      status: 'signed-out',
      showExpiredBanner: true,
    });
    expect(current()).toBeNull();
  });

  it('저장된 refresh가 없으면 서버에 묻지 않고 배너 없이 로그인 화면', async () => {
    const { storage } = memoryStorage(null);
    const fetchSpy = vi.fn<typeof fetch>();
    await expect(
      client({ transport: bodyTransport(storage), fetch: fetchSpy }).start(),
    ).resolves.toEqual({
      status: 'signed-out',
      showExpiredBanner: false,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(['시작', '사용 중'] as const)(
    '재발급 401 + 저장소 삭제 2번 실패(%s) → 만료 전이는 그대로, 알림 + 표시 (agy Medium)',
    async (when) => {
      server.use(
        http.get(`${BASE}/probe`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
        http.post(`${BASE}/auth/refresh`, () => errorBody(401, 'AUTH_REFRESH_INVALID')),
      );
      const { storage } = memoryStorage('stored-1');
      const deletes = vi.spyOn(storage, 'delete').mockRejectedValue(new Error('keychain busy'));
      let marked = false;
      const marker = { set: () => (marked = true), isSet: () => marked, clear: () => {} };
      const onRefreshTokenDeleteError = vi.fn();
      const onSessionExpired = vi.fn();
      const api = client({
        transport: bodyTransport(storage, marker),
        onRefreshTokenDeleteError,
        onSessionExpired,
      });
      if (when === '시작') {
        await expect(api.start()).resolves.toEqual({
          status: 'signed-out',
          showExpiredBanner: true,
        });
      } else {
        api.tokens.setAccessToken('a');
        await expect(api.get('/probe')).rejects.toMatchObject({ status: 401 });
        expect(onSessionExpired).toHaveBeenCalledTimes(1);
      }
      expect(deletes).toHaveBeenCalledTimes(2);
      expect(onRefreshTokenDeleteError).toHaveBeenCalledTimes(1);
      expect(marked).toBe(true);
      expect(api.tokens.getAccessToken()).toBeNull();
    },
  );

  it('BODY인데 응답에 새 refresh가 없으면 응답 오류로 본다 (옛 토큰은 이미 회전됨)', async () => {
    const { storage } = memoryStorage('stored-1');
    server.use(http.post(`${BASE}/auth/refresh`, () => HttpResponse.json(cookieRefresh('a'))));
    await expect(client({ transport: bodyTransport(storage) }).start()).rejects.toMatchObject({
      invalidResponse: true,
    });
  });
});

describe('에러 응답 변환', () => {
  it('403 학원 상태 코드 → onAcademyStateError (세션 재조회 신호)', async () => {
    const onAcademyStateError = vi.fn();
    server.use(http.get(`${BASE}/lectures`, () => errorBody(403, 'ACADEMY_SUSPENDED')));
    const api = client({ onAcademyStateError });
    await expect(api.get('/lectures')).rejects.toMatchObject({
      status: 403,
      code: 'ACADEMY_SUSPENDED',
    });
    expect(onAcademyStateError).toHaveBeenCalledTimes(1);
  });

  it('403 FORBIDDEN은 학원 상태 신호가 아니다 (L-S4)', async () => {
    const onAcademyStateError = vi.fn();
    server.use(http.get(`${BASE}/bills`, () => errorBody(403, 'FORBIDDEN')));
    await expect(client({ onAcademyStateError }).get('/bills')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(onAcademyStateError).not.toHaveBeenCalled();
  });

  it('에러 본문이 HTML이면 상태 코드로 기본 code·문구를 채우고 헤더의 요청 ID를 쓴다', async () => {
    server.use(
      http.get(
        `${BASE}/x`,
        () =>
          new HttpResponse('<html>Bad Gateway</html>', {
            status: 502,
            headers: { 'Content-Type': 'text/html', 'X-Request-Id': 'hdr-502' },
          }),
      ),
    );
    const error = (await client()
      .get('/x')
      .catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('UPSTREAM_ERROR');
    expect(error.message).toBe('일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
    expect(error.requestId).toBe('hdr-502');
    expect(displayRequestId(error)).toBe('hdr-502');
  });

  it('에러 본문이 비었으면 상태 코드 기본값 (404 → NOT_FOUND)', async () => {
    server.use(http.get(`${BASE}/x`, () => new HttpResponse(null, { status: 404 })));
    await expect(client().get('/x')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      requestId: null,
    });
  });

  it('필드가 빠지거나 타입이 틀린 에러 본문도 깨지지 않는다', async () => {
    server.use(
      http.get(`${BASE}/x`, () =>
        HttpResponse.json(
          {
            code: 42,
            message: '',
            fieldErrors: [{ field: 'name' }, { field: 'a', code: 'REQUIRED', message: '필수' }],
          },
          { status: 400 },
        ),
      ),
    );
    const error = (await client()
      .get('/x')
      .catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe('BAD_REQUEST');
    expect(error.message).toBe('요청을 처리하지 못했어요. 다시 시도해 주세요.');
    expect(error.fieldErrors).toEqual([{ field: 'a', code: 'REQUIRED', message: '필수' }]);
  });

  it('모르는 code는 그대로 두고 서버 message를 쓴다', async () => {
    server.use(
      http.post(`${BASE}/lectures`, () =>
        HttpResponse.json(
          {
            status: 409,
            code: 'LECTURE_NAME_TAKEN',
            message: '이미 있는 강의실 이름이에요.',
            requestId: 'r',
          },
          { status: 409 },
        ),
      ),
    );
    await expect(client().post('/lectures', { name: 'A' })).rejects.toMatchObject({
      code: 'LECTURE_NAME_TAKEN',
      message: '이미 있는 강의실 이름이에요.',
    });
  });

  it('4xx에는 요청 ID를 표시하지 않는다 (7.15.1)', async () => {
    server.use(http.post(`${BASE}/x`, () => errorBody(403, 'CSRF_REJECTED', 'req-csrf')));
    const error = await client()
      .post('/x')
      .catch((e: unknown) => e);
    expect(displayRequestId(error)).toBeNull();
  });
});

describe('성공 응답 방어', () => {
  it('성공 본문이 JSON이 아니면 INTERNAL_ERROR(invalidResponse) — 요청 ID는 표시하지 않음', async () => {
    server.use(http.get(`${BASE}/x`, () => new HttpResponse('<html></html>', { status: 200 })));
    const error = (await client()
      .get('/x')
      .catch((e: unknown) => e)) as ApiError;
    expect(error).toMatchObject({ code: 'INTERNAL_ERROR', invalidResponse: true, status: 200 });
    expect(displayRequestId(error)).toBeNull();
  });

  it('200인데 본문이 비었으면 INTERNAL_ERROR', async () => {
    server.use(http.get(`${BASE}/x`, () => new HttpResponse('', { status: 200 })));
    await expect(client().get('/x')).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      invalidResponse: true,
    });
  });

  it('204는 undefined', async () => {
    server.use(http.delete(`${BASE}/x`, () => new HttpResponse(null, { status: 204 })));
    await expect(client().delete('/x')).resolves.toBeUndefined();
  });

  it('세션 응답이 스키마와 다르면 INTERNAL_ERROR(invalidResponse) → L-S3a', async () => {
    server.use(
      http.get(`${BASE}/auth/session`, () =>
        HttpResponse.json({ user: { id: 'x' }, state: 'NEW_STATE' }),
      ),
    );
    await expect(
      client().get('/auth/session', { schema: SessionResponseSchema }),
    ).rejects.toMatchObject({
      invalidResponse: true,
    });
  });

  it('스키마를 통과하면 모르는 필드는 버린다', async () => {
    server.use(
      http.get(`${BASE}/auth/session`, () =>
        HttpResponse.json({
          ...webSessions.chiefReady,
          extra: 'x',
          user: { ...webSessions.chiefReady.user, passwordHash: 'h' },
        }),
      ),
    );
    const session = await client().get('/auth/session', { schema: SessionResponseSchema });
    expect(session).toEqual(webSessions.chiefReady);
  });

  it('스키마 변환 결과를 돌려준다', async () => {
    server.use(http.get(`${BASE}/n`, () => HttpResponse.json({ n: '3' })));
    const schema = z.object({ n: z.coerce.number() });
    await expect(client().get('/n', { schema })).resolves.toEqual({ n: 3 });
  });

  it('쿼리 파라미터: null·undefined는 빼고 붙인다', async () => {
    let url = '';
    server.use(
      http.get(`${BASE}/list`, ({ request }) => {
        url = request.url;
        return HttpResponse.json({ items: [] });
      }),
    );
    await client().get('/list', { query: { page: 2, q: '김 하', status: null, size: undefined } });
    expect(url).toBe(`${BASE}/list?page=2&q=%EA%B9%80+%ED%95%98`);
  });
});

describe('네트워크·시간 초과·취소', () => {
  it('서버에 닿지 못하면 NetworkError (L-S7)', async () => {
    server.use(http.get(`${BASE}/x`, () => HttpResponse.error()));
    await expect(client().get('/x')).rejects.toBeInstanceOf(NetworkError);
  });

  it('시간 초과면 TimeoutError (L-S3a, 요청 ID 없음)', async () => {
    server.use(
      http.get(`${BASE}/slow`, async () => {
        await delay(500);
        return HttpResponse.json({});
      }),
    );
    const error = await client({ timeoutMs: 30 })
      .get('/slow')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TimeoutError);
    expect(displayRequestId(error)).toBeNull();
  });

  it('호출한 쪽이 취소하면 AbortError를 그대로 던진다 (네트워크 오류로 바꾸지 않음)', async () => {
    server.use(
      http.get(`${BASE}/slow`, async () => {
        await delay(500);
        return HttpResponse.json({});
      }),
    );
    const controller = new AbortController();
    const promise = client().get('/slow', { signal: controller.signal });
    controller.abort();
    const error = await promise.catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(NetworkError);
    expect((error as Error).name).toBe('AbortError');
  });
});

describe('리뷰 1회차 (QA B-2·B-5·B-6·B-15, 경로 정규화)', () => {
  it.each(['CSRF_REJECTED', 'FORBIDDEN'])(
    '앱 시작 때 재발급 403 %s → 로그인 화면(signed-out), 배너 없음 (7.15.2)',
    async (code) => {
      server.use(http.post(`${BASE}/auth/refresh`, () => errorBody(403, code)));
      await expect(client().start()).resolves.toEqual({
        status: 'signed-out',
        showExpiredBanner: false,
      });
    },
  );

  it('사용 중 재발급 403 → RefreshRejectedError (L-S4로 보내지 않음, 로그인 만료도 아님)', async () => {
    const onSessionExpired = vi.fn();
    const onAcademyStateError = vi.fn();
    server.use(
      http.post(`${BASE}/auth/refresh`, () => errorBody(403, 'FORBIDDEN')),
      http.get(`${BASE}/items`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
    );
    const api = client({ onSessionExpired, onAcademyStateError });
    api.tokens.setAccessToken('expired');
    const error = await api.get('/items').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RefreshRejectedError);
    expect(error).not.toBeInstanceOf(ApiError);
    expect(isForbiddenError(error)).toBe(false);
    expect(displayRequestId(error)).toBeNull();
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(onAcademyStateError).not.toHaveBeenCalled();
  });

  it('응답 본문을 읽는 중 시간 초과 → TimeoutError (NetworkError 아님)', async () => {
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      const signal = init?.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"a":'));
          signal?.addEventListener('abort', () => controller.error(signal.reason));
        },
      });
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const error = await client({ fetch, timeoutMs: 30 })
      .get('/slow-body')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TimeoutError);
  });

  it('만료 알림 뒤 토큰을 다시 넣으면(1-1 로그인) 다음 만료도 다시 알린다', async () => {
    const onSessionExpired = vi.fn();
    server.use(
      http.post(`${BASE}/auth/refresh`, () => errorBody(401, 'AUTH_REFRESH_INVALID')),
      http.get(`${BASE}/items`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
    );
    const api = client({ onSessionExpired });
    api.tokens.setAccessToken('a');
    await api.get('/items').catch(() => undefined);
    api.tokens.setAccessToken('b'); // 로그인으로 토큰을 넣음 (재발급 성공 아님)
    await api.get('/items').catch(() => undefined);
    expect(onSessionExpired).toHaveBeenCalledTimes(2);
  });

  it('앞 / 없는 경로도 같은 규칙: auth/login 401은 재발급하지 않고 credentials include', async () => {
    let refreshCount = 0;
    let credentials: RequestCredentials | undefined;
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) refreshCount += 1;
      credentials = init?.credentials;
      return new Response(
        JSON.stringify({ status: 401, code: 'AUTH_INVALID_CREDENTIALS', message: 'x' }),
        {
          status: 401,
        },
      );
    };
    const error = await client({ fetch })
      .post('auth/login', { loginId: 'a' })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 401 });
    expect(refreshCount).toBe(0);
    expect(credentials).toBe('include');
  });

  it('?가 붙은 /auth/refresh도 재발급 제외 경로로 본다', async () => {
    let refreshCount = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCount += 1;
        return errorBody(401, 'AUTH_REFRESH_INVALID');
      }),
    );
    await client()
      .post('/auth/refresh?x=1')
      .catch(() => undefined);
    expect(refreshCount).toBe(1);
  });

  it('실제 navigator.locks: 두 탭(클라이언트)의 재발급이 겹치지 않고 차례로 돈다', async () => {
    expect(typeof navigator.locks?.request).toBe('function');
    let active = 0;
    let maxActive = 0;
    let count = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        count += 1;
        await delay(30);
        active -= 1;
        return HttpResponse.json(cookieRefresh(`t-${count}`));
      }),
    );
    const tabA = client({ locks: createLockRunner() });
    const tabB = client({ locks: createLockRunner() });
    await Promise.all([tabA.start(), tabB.start()]);
    expect(count).toBe(2);
    expect(maxActive).toBe(1);
  });
});

describe('1-1 재발급 보강 (01-auth 3.2, 계획 3.4)', () => {
  /** 값을 바꿀 수 있는 셸 저장소 (get 호출 수를 센다) */
  function storageWith(initial: string | null, overrides: Partial<RefreshTokenStorage> = {}) {
    const state = { value: initial, gets: 0 };
    const storage: RefreshTokenStorage = {
      get: async () => {
        state.gets += 1;
        return state.value;
      },
      set: async (token) => {
        state.value = token;
      },
      delete: async () => {
        state.value = null;
      },
      ...overrides,
    };
    return { storage, state };
  }

  it.each([
    ['COOKIE 앱에 BODY 응답(토큰이 본문에 실림)', bodyRefresh('a', 'leak')],
    ['COOKIE 응답인데 refreshToken에 값', cookieRefresh('a', { refreshToken: 'leak' })],
    ['refreshTransport 누락', { ...cookieRefresh('a'), refreshTransport: undefined }],
    ['activeAcademyId 누락', { ...cookieRefresh('a'), activeAcademyId: undefined }],
  ])('판별 유니온: %s → 응답 오류(L-S3a)', async (_name, body) => {
    server.use(http.post(`${BASE}/auth/refresh`, () => HttpResponse.json(body)));
    const api = client();
    await expect(api.start()).rejects.toMatchObject({ invalidResponse: true });
    expect(api.tokens.getAccessToken()).toBeNull();
  });

  it('응답 activeAcademyId가 보낸 academyId와 다르면 onActiveAcademyChanged를 1번 부른다', async () => {
    const onActiveAcademyChanged = vi.fn();
    server.use(refreshOk({ count: 0, bodies: [] }, { activeAcademyId: 7 }));
    const api = client({ getActiveAcademyId: () => 3, onActiveAcademyChanged });
    await expect(api.start()).resolves.toEqual({ status: 'signed-in' });
    expect(onActiveAcademyChanged).toHaveBeenCalledTimes(1);
    expect(onActiveAcademyChanged).toHaveBeenCalledWith(7);
  });

  it.each([
    ['같은 학원', () => 3, 3],
    ['보낸 학원 없음(앱 시작 — 어차피 세션을 받음)', () => null, 7],
  ])('activeAcademyId: %s → 부르지 않는다', async (_name, getActiveAcademyId, returned) => {
    const onActiveAcademyChanged = vi.fn();
    server.use(refreshOk({ count: 0, bodies: [] }, { activeAcademyId: returned }));
    await client({ getActiveAcademyId, onActiveAcademyChanged }).start();
    expect(onActiveAcademyChanged).not.toHaveBeenCalled();
  });

  it('BODY 409 → 다시 보내기 전에 저장소를 다시 읽어 새 토큰으로 보낸다', async () => {
    const { storage, state } = storageWith('rt-1');
    const sent: unknown[] = [];
    server.use(
      http.post(`${BASE}/auth/refresh`, async ({ request }) => {
        sent.push(await request.json());
        if (sent.length === 1) {
          state.value = 'rt-2'; // 그사이 다른 웹뷰가 회전해 저장함
          return errorBody(409, 'AUTH_REFRESH_CONCURRENT');
        }
        return HttpResponse.json(bodyRefresh('access-2', 'rt-3'));
      }),
    );
    const api = client({ transport: bodyTransport(storage) });
    await expect(api.start()).resolves.toEqual({ status: 'signed-in' });
    expect(state.gets).toBe(2);
    expect(sent).toEqual([{ refreshToken: 'rt-1' }, { refreshToken: 'rt-2' }]);
    expect(state.value).toBe('rt-3');
  });

  it('BODY 409 뒤 다시 읽은 값이 없으면(다른 곳에서 로그아웃) 다시 보내지 않고 로그인 화면', async () => {
    const { storage, state } = storageWith('rt-1');
    let count = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        count += 1;
        state.value = null;
        return errorBody(409, 'AUTH_REFRESH_CONCURRENT');
      }),
    );
    await expect(client({ transport: bodyTransport(storage) }).start()).resolves.toEqual({
      status: 'signed-out',
      showExpiredBanner: true,
    });
    expect(count).toBe(1);
  });

  it('사용 중 재발급 403 → 로그아웃 안 함(토큰 유지), onRefreshRejected는 동시 요청이 여럿이어도 1번', async () => {
    const onRefreshRejected = vi.fn();
    const onSessionExpired = vi.fn();
    let refreshCount = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCount += 1;
        return errorBody(403, 'CSRF_REJECTED');
      }),
      http.get(`${BASE}/items/:id`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
    );
    const api = client({ onRefreshRejected, onSessionExpired });
    api.tokens.setAccessToken('expired');

    const results = await Promise.allSettled([api.get('/items/1'), api.get('/items/2')]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    // 로그인 상태 유지 — 앱이 /login으로 보내지 않게 (QA F1 O-1, 화면 2.8)
    expect(api.tokens.getAccessToken()).toBe('expired');
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(refreshCount).toBe(1);
    expect(onRefreshRejected).toHaveBeenCalledTimes(1);
    expect(onRefreshRejected.mock.calls[0]?.[0]).toBeInstanceOf(RefreshRejectedError);
  });

  it('거부 뒤 다음 요청은 만료된 access를 보내지 않고 재발급부터 한다 (R1-2), 알림은 쌓이지 않는다', async () => {
    const onRefreshRejected = vi.fn();
    let refreshCount = 0;
    const authHeaders: (string | null)[] = [];
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCount += 1;
        return errorBody(403, 'CSRF_REJECTED');
      }),
      http.get(`${BASE}/items/:id`, ({ request }) => {
        authHeaders.push(request.headers.get('Authorization'));
        return errorBody(401, 'AUTH_TOKEN_EXPIRED');
      }),
    );
    const api = client({ onRefreshRejected });
    api.tokens.setAccessToken('expired');
    await api.get('/items/1').catch(() => undefined);
    expect(authHeaders).toEqual(['Bearer expired']);

    // 다음 요청: 원요청 없이 재발급 1번 → 또 403 → 그대로 실패(반복 없음)
    await expect(api.get('/items/2')).rejects.toBeInstanceOf(RefreshRejectedError);
    expect(authHeaders).toEqual(['Bearer expired']);
    expect(refreshCount).toBe(2);
    expect(onRefreshRejected).toHaveBeenCalledTimes(1);
  });

  it('거부 뒤 재발급이 성공하면 새 토큰으로 원요청을 보내고 거부 상태가 풀린다 (화면 2.8 "이동해 재발급 성공 → 사라짐")', async () => {
    const onRefreshRejected = vi.fn();
    let reject = true;
    const authHeaders: (string | null)[] = [];
    server.use(
      http.post(`${BASE}/auth/refresh`, () =>
        reject ? errorBody(403, 'CSRF_REJECTED') : HttpResponse.json(cookieRefresh('fresh')),
      ),
      http.get(`${BASE}/items/:id`, ({ request }) => {
        const auth = request.headers.get('Authorization');
        authHeaders.push(auth);
        return auth === 'Bearer fresh'
          ? HttpResponse.json({ ok: true })
          : errorBody(401, 'AUTH_TOKEN_EXPIRED');
      }),
    );
    const api = client({ onRefreshRejected });
    api.tokens.setAccessToken('expired');
    await api.get('/items/1').catch(() => undefined);

    reject = false;
    await expect(api.get('/items/2')).resolves.toEqual({ ok: true });
    expect(authHeaders).toEqual(['Bearer expired', 'Bearer fresh']);
    expect(api.tokens.getAccessToken()).toBe('fresh');

    // 풀린 뒤 다시 거부되면 다시 알린다
    reject = true;
    api.tokens.setAccessToken('expired-again');
    await api.get('/items/3').catch(() => undefined);
    expect(onRefreshRejected).toHaveBeenCalledTimes(2);
  });

  it('거부 뒤 먼저 한 재발급이 401 → 로그인 만료(L-S8), 원요청은 보내지 않는다', async () => {
    const onSessionExpired = vi.fn();
    let refreshCount = 0;
    let itemHits = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCount += 1;
        return refreshCount === 1
          ? errorBody(403, 'CSRF_REJECTED')
          : errorBody(401, 'AUTH_REFRESH_INVALID');
      }),
      http.get(`${BASE}/items/:id`, () => {
        itemHits += 1;
        return errorBody(401, 'AUTH_TOKEN_EXPIRED');
      }),
    );
    const api = client({ onSessionExpired });
    api.tokens.setAccessToken('expired');
    await api.get('/items/1').catch(() => undefined);

    await expect(api.get('/items/2')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_REQUIRED',
    });
    expect(itemHits).toBe(1);
    expect(api.tokens.getAccessToken()).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledWith({ showExpiredBanner: true });
  });

  it('거부 뒤에도 로그아웃 요청은 재발급 없이 보낸다 (재발급 제외 경로)', async () => {
    let refreshCount = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCount += 1;
        return errorBody(403, 'CSRF_REJECTED');
      }),
      http.get(`${BASE}/items`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
      http.post(`${BASE}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
    );
    const api = client();
    api.tokens.setAccessToken('expired');
    await api.get('/items').catch(() => undefined);
    await expect(api.post('/auth/logout')).resolves.toBeUndefined();
    expect(refreshCount).toBe(1);
  });

  it('앱 시작 때 재발급 403은 onRefreshRejected를 부르지 않는다 (로그인 화면, 배너 없음)', async () => {
    const onRefreshRejected = vi.fn();
    server.use(http.post(`${BASE}/auth/refresh`, () => errorBody(403, 'CSRF_REJECTED')));
    await expect(client({ onRefreshRejected }).start()).resolves.toMatchObject({
      status: 'signed-out',
    });
    expect(onRefreshRejected).not.toHaveBeenCalled();
  });

  it('BODY 회전 refresh 저장이 한 번 실패하면 다시 저장한다', async () => {
    let attempts = 0;
    const { storage, state } = storageWith('rt-1', {
      set: async (token) => {
        attempts += 1;
        if (attempts === 1) throw new Error('keychain busy');
        state.value = token;
      },
    });
    server.use(
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.json(bodyRefresh('a', 'rt-2'))),
    );
    const onRefreshTokenSaveError = vi.fn();
    await client({ transport: bodyTransport(storage), onRefreshTokenSaveError }).start();
    expect(attempts).toBe(2);
    expect(state.value).toBe('rt-2');
    expect(onRefreshTokenSaveError).not.toHaveBeenCalled();
  });

  it('BODY 회전 refresh 저장이 두 번 실패하면 알리고 계속 쓴다 (☑️Q4 A)', async () => {
    const failure = new Error('keychain unavailable');
    const { storage } = storageWith('rt-1', {
      set: async () => {
        throw failure;
      },
    });
    server.use(
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.json(bodyRefresh('a', 'rt-2'))),
    );
    const onRefreshTokenSaveError = vi.fn();
    const api = client({ transport: bodyTransport(storage), onRefreshTokenSaveError });
    await expect(api.start()).resolves.toEqual({ status: 'signed-in' });
    expect(api.tokens.getAccessToken()).toBe('a');
    expect(onRefreshTokenSaveError).toHaveBeenCalledTimes(1);
    expect(onRefreshTokenSaveError).toHaveBeenCalledWith(failure);
  });
});

describe('Retry-After (01-auth 6.1, F1에서 옮겨 옴)', () => {
  it.each([
    ['900', 900],
    ['30', 30],
    [' 61 ', 61],
    ['0', 0],
    [null, null],
    ['', null],
    ['abc', null],
    ['-5', null],
    ['1.5', null],
    ['Wed, 03 Dec 2026 10:00:00 GMT', null],
    ['99999999999999999999', null],
  ])('parseRetryAfter(%j) → %j (정수 초만)', (header, expected) => {
    expect(parseRetryAfter(header)).toBe(expected);
  });

  it('429 응답의 Retry-After 헤더를 ApiError.retryAfterSeconds로 읽는다', async () => {
    server.use(
      http.post(`${BASE}/auth/login`, () =>
        HttpResponse.json(
          { status: 429, code: 'RATE_LIMITED', message: '요청이 많아요', requestId: 'r' },
          { status: 429, headers: { 'Retry-After': '900' } },
        ),
      ),
    );
    const error = await client()
      .post('/auth/login', {})
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 900 });
    expect(displayRequestId(error)).toBeNull();
  });

  it('헤더가 없으면 retryAfterSeconds는 null', async () => {
    server.use(http.get(`${BASE}/items`, () => errorBody(429, 'RATE_LIMITED')));
    await expect(client().get('/items')).rejects.toMatchObject({ retryAfterSeconds: null });
  });

  it('사용 중 재발급 429 → 원요청이 그 오류로 실패하고 로그아웃하지 않는다 (화면 2.3)', async () => {
    const onSessionExpired = vi.fn();
    server.use(
      http.get(`${BASE}/items`, () => errorBody(401, 'AUTH_TOKEN_EXPIRED')),
      http.post(`${BASE}/auth/refresh`, () =>
        HttpResponse.json(
          { status: 429, code: 'RATE_LIMITED', message: 'x', requestId: 'r' },
          { status: 429, headers: { 'Retry-After': '30' } },
        ),
      ),
    );
    const api = client({ onSessionExpired });
    api.tokens.setAccessToken('expired');
    await expect(api.get('/items')).rejects.toMatchObject({ status: 429, retryAfterSeconds: 30 });
    expect(api.tokens.getAccessToken()).toBe('expired');
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
});

describe('Z-2 재발급으로 활성 학원이 바뀌면 원요청을 다시 보내지 않는다 (QA F1 Z-2, 사용자 결정)', () => {
  /** access `old`는 401, 재발급은 학원 7(`new`)로 바꿔 준다. 요청 수를 센다 */
  function setup() {
    const hits = { items: 0, session: 0, refresh: 0, posts: 0 };
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        hits.refresh += 1;
        return HttpResponse.json(cookieRefresh('new', { activeAcademyId: 7 }));
      }),
      http.get(`${BASE}/items`, ({ request }) => {
        hits.items += 1;
        return request.headers.get('Authorization') === 'Bearer new'
          ? HttpResponse.json({ ok: true })
          : errorBody(401, 'AUTH_TOKEN_EXPIRED');
      }),
      http.post(`${BASE}/notices`, () => {
        hits.posts += 1;
        return errorBody(401, 'AUTH_TOKEN_EXPIRED');
      }),
      http.get(`${BASE}/auth/session`, () => {
        hits.session += 1;
        return HttpResponse.json(webSessions.teacherReady);
      }),
    );
    return hits;
  }

  it('변경 요청: 401 → 재발급(학원 바뀜) → 다시 보내지 않고 ActiveAcademyChangedError', async () => {
    const hits = setup();
    const onActiveAcademyChanged = vi.fn();
    const api = client({ getActiveAcademyId: () => 3, onActiveAcademyChanged });
    api.tokens.setAccessToken('old');

    const error = await api.post('/notices', { title: 'x' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ActiveAcademyChangedError);
    expect(error).toMatchObject({ activeAcademyId: 7 });
    expect(isRetryableError(error)).toBe(false);
    expect(hits.posts).toBe(1); // 새 학원 토큰으로 다시 나가지 않음
    expect(onActiveAcademyChanged).toHaveBeenCalledExactlyOnceWith(7);
    expect(api.tokens.getAccessToken()).toBe('new'); // 토큰은 새 학원 것으로 바뀐다(로그아웃 아님)
  });

  it('같은 재발급을 기다린 동시 요청도 모두 실패한다 (재발급 1번)', async () => {
    const hits = setup();
    const api = client({ getActiveAcademyId: () => 3 });
    api.tokens.setAccessToken('old');

    const results = await Promise.allSettled([api.get('/items'), api.get('/items')]);

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    for (const r of results) {
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(ActiveAcademyChangedError);
    }
    expect(hits.refresh).toBe(1);
    expect(hits.items).toBe(2);
  });

  it('바뀐 뒤 새로 시작한 요청(콜백의 세션 재조회·다음 요청)은 정상으로 보낸다', async () => {
    const hits = setup();
    let academyId = 3;
    let sessionLoad: Promise<unknown> | null = null;
    const api = client({
      getActiveAcademyId: () => academyId,
      onActiveAcademyChanged: (id) => {
        academyId = id ?? 0;
        sessionLoad = api.get('/auth/session');
      },
    });
    api.tokens.setAccessToken('old');

    await expect(api.get('/items')).rejects.toBeInstanceOf(ActiveAcademyChangedError);
    await expect(sessionLoad).resolves.toEqual(webSessions.teacherReady);
    await expect(api.get('/items')).resolves.toEqual({ ok: true });
    expect(hits.session).toBe(1);
  });

  it('거부 뒤 먼저 하는 재발급에서 학원이 바뀌어도 원요청을 보내지 않는다', async () => {
    const hits = { items: 0 };
    let refreshCount = 0;
    server.use(
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCount += 1;
        return refreshCount === 1
          ? errorBody(403, 'CSRF_REJECTED')
          : HttpResponse.json(cookieRefresh('new', { activeAcademyId: 7 }));
      }),
      http.get(`${BASE}/items`, () => {
        hits.items += 1;
        return errorBody(401, 'AUTH_TOKEN_EXPIRED');
      }),
    );
    const api = client({ getActiveAcademyId: () => 3 });
    api.tokens.setAccessToken('old');
    await expect(api.get('/items')).rejects.toBeInstanceOf(RefreshRejectedError);

    await expect(api.get('/items')).rejects.toBeInstanceOf(ActiveAcademyChangedError);
    expect(hits.items).toBe(1); // 두 번째 요청은 서버로 나가지 않음
  });
});
