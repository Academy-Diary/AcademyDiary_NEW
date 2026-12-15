// HTTP 래퍼의 요청 중단 신호 (tester C1-4 B-3): 시간 초과·호출자 취소가 걸리고, 끝나면 타이머·리스너가 남지 않는다.
// 가짜 타이머로 타이머 수를 세므로 MSW 서버 없이(앞 테스트의 남은 비동기 작업이 섞이지 않게) fetch를 직접 넣는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cookieTransport } from '../auth/transport.js';
import { trackedCaller } from '../test/abort.js';
import { createApiClient, type ApiClientConfig } from './client.js';
import { TimeoutError } from './errors.js';
import { noLockRunner } from './web-locks.js';

function client(overrides: Partial<ApiClientConfig> = {}) {
  return createApiClient({
    baseUrl: 'http://api.test/api/v1',
    transport: cookieTransport,
    locks: noLockRunner,
    ...overrides,
  });
}

/** COOKIE 재발급 응답 본문 (01-auth 3.2) */
function cookieRefresh(accessToken: string) {
  return {
    accessToken,
    accessTokenExpiresAt: '2026-12-03T01:15:00.000Z',
    refreshTransport: 'COOKIE',
    refreshToken: null,
    refreshTokenExpiresAt: null,
    activeAcademyId: null,
  };
}

describe('요청 중단 신호 — 시간 초과·취소와 정리 (tester C1-4 B-3, WebKit)', () => {
  const TIMEOUT_MS = 1000;
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  /** 끊길 때까지 응답하지 않는 fetch — 끊기면 신호 이유로 거부(브라우저 fetch와 같음). 받은 신호를 모은다 */
  function hangingFetch(seen: AbortSignal[] = []): typeof fetch {
    return (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        seen.push(signal);
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
  }

  /** 본문 앞부분만 보내고 끊길 때까지 멈추는 응답. 본문을 읽기 시작하면 `reading`이 풀린다 */
  function stalledBody() {
    let started!: () => void;
    const reading = new Promise<void>((resolve) => (started = resolve));
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      const signal = init?.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"a":'));
          signal?.addEventListener('abort', () => controller.error(signal.reason), { once: true });
        },
        pull: () => started(),
      });
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    return { fetch, reading };
  }

  const serverError = () =>
    Promise.resolve(
      Response.json(
        { status: 500, code: 'INTERNAL_ERROR', message: '서버 문구', requestId: 'req-1' },
        { status: 500 },
      ),
    );

  it.each([
    ['성공', () => Promise.resolve(Response.json({ ok: true }))],
    ['HTTP 오류(500)', serverError],
    ['네트워크 오류', () => Promise.reject(new TypeError('fetch failed'))],
  ] as const)('%s 뒤 타이머·호출자 리스너가 남지 않는다', async (_name, respond) => {
    const caller = trackedCaller();
    await client({ fetch: respond, timeoutMs: TIMEOUT_MS })
      .get('/x', { signal: caller.signal })
      .catch(() => undefined);
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });

  it('응답이 없으면 정한 시간에 끊고 TimeoutError — 타이머·리스너가 남지 않는다', async () => {
    const caller = trackedCaller();
    const seen: AbortSignal[] = [];
    const promise = client({ fetch: hangingFetch(seen), timeoutMs: TIMEOUT_MS }).get('/x', {
      signal: caller.signal,
    });
    const settled = vi.fn();
    promise.then(settled, settled);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalled(); // 요청마다 둔 타이머가 끊는다 (실제 시간을 기다리지 않음)
    await expect(promise).rejects.toBeInstanceOf(TimeoutError);
    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toBe(caller.signal);
    expect(seen[0]?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });

  it('Safari처럼 끊긴 fetch가 이유와 상관없이 AbortError로 거부해도 시간 초과면 TimeoutError (tester ⚪-9)', async () => {
    const safariFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Fetch is aborted', 'AbortError')),
        );
      });
    const caller = trackedCaller();
    const promise = client({ fetch: safariFetch, timeoutMs: TIMEOUT_MS }).get('/x', {
      signal: caller.signal,
    });
    promise.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    await expect(promise).rejects.toBeInstanceOf(TimeoutError);
  });

  it('fetch에 결합 신호(AbortSignal.any·timeout)를 넘기지 않는다 — WebKit이 GC로 거둬 시간 초과가 걸리지 않음', async () => {
    const any = vi.spyOn(AbortSignal, 'any');
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      const caller = trackedCaller();
      await client({ fetch: () => Promise.resolve(Response.json({})) }).get('/x', {
        signal: caller.signal,
      });
      await client({ fetch: () => Promise.resolve(Response.json({})) }).get('/x');
      expect(any).not.toHaveBeenCalled();
      expect(timeout).not.toHaveBeenCalled();
    } finally {
      any.mockRestore();
      timeout.mockRestore();
    }
  });

  /**
   * 호출자 취소 이유: 기본(AbortError)과 AbortError가 아닌 이유 — 후자가 있어야 "호출자 취소 먼저" 판정을 지킨다
   * (빠지면 AbortError가 아닌 이유는 NetworkError로 바뀜 — agy Gemini B-3 #2)
   */
  const callerReasons = [
    ['기본 AbortError', () => undefined],
    ["AbortError가 아닌 이유(new Error('쿼리 취소'))", () => new Error('쿼리 취소')],
  ] as const;

  it.each(callerReasons)(
    '호출자가 취소하면(%s) 그 이유 그대로 거부(TimeoutError·NetworkError 아님) — 타이머·리스너가 남지 않는다',
    async (_name, reason) => {
      const caller = trackedCaller();
      const promise = client({ fetch: hangingFetch(), timeoutMs: TIMEOUT_MS }).get('/x', {
        signal: caller.signal,
      });
      caller.controller.abort(reason());
      const error = await promise.catch((e: unknown) => e);
      expect(error).toBe(caller.signal.reason);
      if (reason() === undefined) expect((error as Error).name).toBe('AbortError');
      expect(vi.getTimerCount()).toBe(0);
      expect(caller.listenerCount()).toBe(0);
    },
  );

  it('시간 초과와 같은 틱에 호출자도 취소하면 호출자 취소로 본다 — 판정 순서: 호출자 취소 → 시간 초과 (QA I-1)', async () => {
    const caller = trackedCaller();
    const seen: AbortSignal[] = [];
    const promise = client({ fetch: hangingFetch(seen), timeoutMs: TIMEOUT_MS }).get('/x', {
      signal: caller.signal,
    });
    promise.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
    expect(seen).toHaveLength(1);
    // 시간 초과가 울려 fetch가 거부됐지만 그 처리(마이크로태스크) 전에 호출자가 취소한다
    vi.advanceTimersByTime(1);
    caller.controller.abort(new Error('쿼리 취소'));
    const error = await promise.catch((e: unknown) => e);
    // TimeoutError(L-S3a)로 바꾸지 않고 끊긴 fetch의 오류 그대로 — 취소된 쿼리의 오류는 TanStack이 버린다
    expect(error).not.toBeInstanceOf(TimeoutError);
    expect(error).toBe(seen[0]?.reason);
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });

  it('호출자 신호가 있을 때 본문을 읽다 시간 초과 → TimeoutError, 정리됨 (QA B-5)', async () => {
    const caller = trackedCaller();
    const { fetch, reading } = stalledBody();
    const promise = client({ fetch, timeoutMs: TIMEOUT_MS }).get('/x', { signal: caller.signal });
    promise.catch(() => undefined);
    await reading;
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    await expect(promise).rejects.toBeInstanceOf(TimeoutError);
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });

  it.each(callerReasons)(
    '본문을 읽다 호출자가 취소(%s) → 호출자 이유 그대로, 정리됨',
    async (_name, reason) => {
      const caller = trackedCaller();
      const { fetch, reading } = stalledBody();
      const promise = client({ fetch, timeoutMs: TIMEOUT_MS }).get('/x', {
        signal: caller.signal,
      });
      promise.catch(() => undefined);
      await reading;
      caller.controller.abort(reason());
      await expect(promise).rejects.toBe(caller.signal.reason);
      expect(vi.getTimerCount()).toBe(0);
      expect(caller.listenerCount()).toBe(0);
    },
  );

  it('401 → 재발급 → 다시 보냄: 보낼 때마다 새 신호, 끝나면 타이머·리스너가 남지 않는다', async () => {
    const caller = trackedCaller();
    const signals: (AbortSignal | null | undefined)[] = [];
    let itemCalls = 0;
    const fetch: typeof globalThis.fetch = (input, init) => {
      signals.push(init?.signal);
      if (String(input).endsWith('/auth/refresh')) {
        return Promise.resolve(Response.json(cookieRefresh('token-2')));
      }
      itemCalls += 1;
      if (itemCalls > 1) return Promise.resolve(Response.json({ ok: true }));
      return Promise.resolve(
        Response.json(
          { status: 401, code: 'AUTH_TOKEN_EXPIRED', message: '만료', requestId: 'req-1' },
          { status: 401 },
        ),
      );
    };
    const api = client({ fetch, timeoutMs: TIMEOUT_MS });
    api.tokens.setAccessToken('expired');
    await expect(api.get('/items', { signal: caller.signal })).resolves.toEqual({ ok: true });
    expect(signals).toHaveLength(3); // 원요청 → 재발급(호출자 신호 없음) → 다시 보냄
    expect(new Set(signals).size).toBe(3);
    expect(signals).not.toContain(caller.signal);
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });
});
