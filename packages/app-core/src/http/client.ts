/**
 * HTTP 래퍼 (00-common 17.1, 0-5 계획 4장). axios·ky 없이 fetch만 쓴다(frontend-stack 3.4).
 *
 * - 기본 경로 `/api/v1`(Vite 프록시 → 같은 출처, 0-5 Q1). `Authorization: Bearer <메모리 토큰>`.
 * - `/auth/*`만 `credentials: 'include'`(refresh 쿠키 `Path=/api/v1/auth`).
 * - 시간 초과 15초(`AbortSignal.timeout`) → TimeoutError. 서버에 닿지 못하면 NetworkError.
 * - 401(`/auth/login·refresh·logout` 제외) → 재발급 1번(동시 401 여러 개여도 공유) → 원요청 **1회만** 재시도
 *   → 재발급이 401이거나 재시도도 401이면 토큰 삭제 + `onSessionExpired`(앱: 캐시 비움 + L-S8).
 * - 재발급 응답은 shared `RefreshResponseSchema`(`refreshTransport` 판별 유니온)로 검사하고, 이 앱의 전송 방식과 다르면 응답 오류.
 * - 재발급 409 `AUTH_REFRESH_CONCURRENT` → 300ms 뒤 1번 더. BODY는 다시 보내기 전에 저장소를 **다시 읽는다**(01-auth 3.2).
 * - 재발급 응답 `activeAcademyId` ≠ 보낸 `academyId` → `onActiveAcademyChanged`(앱: 세션 재조회, 01-auth 3.2·11.3-2).
 * - 재발급 403(CSRF 거부 등, design-system 7.15.2) → 시작 때는 signed-out(로그인 화면, 배너 없음).
 *   사용 중이면 `onRefreshRejected`(앱: 거부 배너, 01-auth 화면 2.8) + RefreshRejectedError(L-S4로 보내지 않음). 로그아웃시키지 않는다.
 *   거부된 뒤에는 만료된 access를 **다시 보내지 않고** 다음 요청이 먼저 재발급한다(QA 0-5 B R1-2 — 401→403 되풀이 방지).
 *   access를 지우지는 않는다: 앱의 "로그인 상태"(토큰 있음)가 유지돼야 다른 화면 이동이 /login으로 가지 않는다(QA F1 O-1).
 * - 403 학원 상태 코드 → `onAcademyStateError`(앱: 세션 쿼리 무효화 → 전체 화면).
 * - 성공 본문이 비었거나 JSON이 아니거나 스키마와 다르면 ApiError(INTERNAL_ERROR, invalidResponse) → L-S3a.
 */
import { ErrorCode, RefreshResponseSchema, RefreshTransport } from '@academy/shared';
import type { z } from 'zod';

import { createTokenStore, type TokenStore } from '../auth/token-store.js';
import type { RefreshTokenStorage, RefreshTransportConfig } from '../auth/transport.js';
import {
  ApiError,
  NetworkError,
  RefreshRejectedError,
  TimeoutError,
  apiErrorFromResponse,
  defaultMessageForCode,
  isAcademyStateError,
} from './errors.js';
import { createLockRunner, type LockRunner } from './web-locks.js';

export const DEFAULT_BASE_URL = '/api/v1';
export const DEFAULT_TIMEOUT_MS = 15_000;
/** 재발급 409 뒤 다시 시도할 때까지 (00-common 6장 "300ms 정도") */
export const REFRESH_CONCURRENT_RETRY_MS = 300;
/** 탭 사이 재발급 잠금 이름 (00-common 7.4-5) */
export const REFRESH_LOCK_NAME = 'auth-refresh';

const REFRESH_PATH = '/auth/refresh';
/** 401이어도 재발급하지 않는 경로 (00-common 6장) */
const NO_REFRESH_PATHS = new Set(['/auth/login', REFRESH_PATH, '/auth/logout']);

/**
 * 경로 정규화 — URL 만들기·`/auth/*` 판정·재발급 제외 판정이 모두 같은 값을 본다.
 * 앞 `/`를 하나로 맞추고, 판정용 경로에서는 `?`·`#` 뒤를 뺀다.
 */
export function normalizePath(path: string): string {
  return `/${path.trim().replace(/^\/+/, '')}`;
}

function pathOnly(normalized: string): string {
  const cut = normalized.search(/[?#]/);
  return cut === -1 ? normalized : normalized.slice(0, cut);
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions<T> {
  query?: Record<string, QueryValue>;
  /** JSON으로 보낸다. 상태를 바꾸는 요청은 본문이 없어도 된다 */
  body?: unknown;
  signal?: AbortSignal;
  /** 성공 본문 검증 스키마. 실패하면 ApiError(INTERNAL_ERROR, invalidResponse) */
  schema?: z.ZodType<T>;
  headers?: Record<string, string>;
}

export interface SessionExpiredInfo {
  /** L-S8 배너를 보일지 — 이 페이지에서 로그인 상태로 쓰던 중이었으면 true (00-layout L-S8 표시 시점) */
  showExpiredBanner: boolean;
}

export interface ApiClientConfig {
  baseUrl?: string;
  transport: RefreshTransportConfig;
  /** 재발급 본문에 넣을 현재 활성 학원 — 다른 탭이 학원을 바꿔도 이 탭은 같은 학원 유지 (00-common 2.4) */
  getActiveAcademyId?: () => number | null;
  /** 사용 중 로그인을 잃음 (토큰은 이미 지움). 앱: queryClient.clear() + /login(?reason=expired) */
  onSessionExpired?: (info: SessionExpiredInfo) => void;
  /** 403 학원·소속·계정 상태 코드 → 세션 재조회 (00-common 6장) */
  onAcademyStateError?: (error: ApiError) => void;
  /**
   * 재발급 응답의 활성 학원이 보낸 `academyId`와 다름 → 세션 재조회 (01-auth 3.2). 토스트·배너 없음.
   * 보낸 `academyId`가 없으면(앱 시작 등) 부르지 않는다 — 그때는 어차피 세션을 받는다.
   */
  onActiveAcademyChanged?: (activeAcademyId: number | null) => void;
  /**
   * 사용 중 재발급이 403으로 거부됨 → 앱이 거부 배너를 띄운다(01-auth 화면 2.8). 앱 시작 때는 부르지 않는다.
   * 다시 토큰을 받기 전까지(`tokens.setAccessToken`) 한 번만 부른다 — 배너가 쌓이지 않게.
   */
  onRefreshRejected?: (error: RefreshRejectedError) => void;
  /**
   * BODY: 회전된 refresh를 저장소에 2번(1회 재시도) 넣지 못함. 사용은 계속한다(☑️1-1 계획 Q4 A) — 앱은 로그만 남긴다.
   * 토큰 값은 넘기지 않는다.
   */
  onRefreshTokenSaveError?: (error: unknown) => void;
  timeoutMs?: number;
  fetch?: typeof fetch;
  locks?: LockRunner;
  tokenStore?: TokenStore;
  /** 테스트에서 줄이기 위한 값 */
  concurrentRetryDelayMs?: number;
}

/** 앱 시작 결과 (00-common 17.1-3) */
export type StartResult =
  | { status: 'signed-in' }
  | {
      status: 'signed-out';
      /** 셸에 저장된 refresh가 있었는데 실패한 경우만 true (웹 시작 실패는 배너 없음 — L-S8 표) */
      showExpiredBanner: boolean;
    };

export interface ApiClient {
  request<T = unknown>(method: HttpMethod, path: string, options?: RequestOptions<T>): Promise<T>;
  get<T = unknown>(path: string, options?: Omit<RequestOptions<T>, 'body'>): Promise<T>;
  post<T = unknown>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions<T>, 'body'>,
  ): Promise<T>;
  patch<T = unknown>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions<T>, 'body'>,
  ): Promise<T>;
  put<T = unknown>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions<T>, 'body'>,
  ): Promise<T>;
  delete<T = unknown>(path: string, options?: Omit<RequestOptions<T>, 'body'>): Promise<T>;
  /**
   * 앱 시작: 메모리 토큰이 없으면 재발급(웹 = 쿠키, 셸 = secureStore 값).
   * 시간 초과·네트워크·5xx는 throw한다(L-S3a·L-S7 — 로그인 만료가 아님).
   */
  start(): Promise<StartResult>;
  readonly tokens: TokenStore;
}

type RefreshOutcome = { ok: true } | { ok: false; hadStoredToken: boolean };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function createApiClient(config: ApiClientConfig): ApiClient {
  const baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = config.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const locks = config.locks ?? createLockRunner();
  const store = config.tokenStore ?? createTokenStore();
  const concurrentDelay = config.concurrentRetryDelayMs ?? REFRESH_CONCURRENT_RETRY_MS;
  const transport = config.transport;

  let refreshInFlight: Promise<RefreshOutcome> | null = null;
  /** 같은 실패로 onSessionExpired가 여러 번 불리지 않게 (동시 401 여러 개) */
  let expiredNotified = false;
  /** 같은 거부로 onRefreshRejected가 여러 번 불리지 않게 (동시 요청·다음 요청의 같은 403) */
  let rejectedNotified = false;
  /**
   * 메모리 access가 이미 401을 받았고 재발급이 403으로 거부된 상태.
   * 이때 access는 보내지 않고(만료된 것) 다음 요청 전에 재발급을 먼저 한다. 새 토큰·clear로 풀린다.
   */
  let accessStale = false;
  /**
   * 토큰을 넣는 모든 경로(재발급·1-1 로그인의 `tokens.setAccessToken`)에서 만료 알림 표시를 푼다
   * → 다시 로그인한 뒤 또 만료되면 onSessionExpired가 다시 불린다 (QA B-6)
   */
  const tokens: TokenStore = {
    getAccessToken: () => store.getAccessToken(),
    setAccessToken(token) {
      store.setAccessToken(token);
      expiredNotified = false;
      rejectedNotified = false;
      accessStale = false;
    },
    clear() {
      store.clear();
      accessStale = false;
    },
    hasSignedInThisPage: () => store.hasSignedInThisPage(),
  };

  function buildUrl(path: string, query?: Record<string, QueryValue>): string {
    let url = `${baseUrl}${normalizePath(path)}`;
    if (query) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null) continue;
        params.append(key, String(value));
      }
      const qs = params.toString();
      if (qs) url += `${url.includes('?') ? '&' : '?'}${qs}`;
    }
    return url;
  }

  /** 응답 + 본문 읽기에도 쓸 신호 (본문을 읽다 시간 초과돼도 TimeoutError — QA B-5) */
  interface Sent {
    response: Response;
    timeoutSignal: AbortSignal;
    callerSignal: AbortSignal | undefined;
  }

  /** 네트워크·시간 초과·취소를 오류 객체로 바꾼다 (fetch와 본문 읽기 공통) */
  function mapTransportError(
    error: unknown,
    timeoutSignal: AbortSignal,
    callerSignal?: AbortSignal,
  ): unknown {
    if (callerSignal?.aborted) return error; // 호출한 쪽이 취소함 (쿼리 취소 등) — 그대로 전달
    if (timeoutSignal.aborted) return new TimeoutError(error);
    if (isAbortError(error)) return error;
    return new NetworkError(error);
  }

  /** fetch 한 번 (재발급 판단 없음) */
  async function send(
    method: HttpMethod,
    path: string,
    options: RequestOptions<unknown>,
    withAuth: boolean,
  ): Promise<Sent> {
    const headers = new Headers({ Accept: 'application/json', ...options.headers });
    let body: string | undefined;
    if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(options.body);
    }
    const token = withAuth ? tokens.getAccessToken() : null;
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;
    const isAuthPath = pathOnly(normalizePath(path)).startsWith('/auth/');
    try {
      const response = await fetchImpl(buildUrl(path, options.query), {
        method,
        headers,
        body,
        signal,
        credentials: isAuthPath ? 'include' : 'same-origin',
      });
      return { response, timeoutSignal, callerSignal: options.signal };
    } catch (error) {
      throw mapTransportError(error, timeoutSignal, options.signal);
    }
  }

  async function readText({ response, timeoutSignal, callerSignal }: Sent): Promise<string> {
    try {
      return await response.text();
    } catch (error) {
      throw mapTransportError(error, timeoutSignal, callerSignal);
    }
  }

  async function toError(sent: Sent): Promise<ApiError> {
    const { response } = sent;
    const text = await readText(sent);
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null; // HTML 오류 페이지 등 — 상태 코드로 기본 code를 채운다
    }
    return apiErrorFromResponse(response.status, json, response.headers.get('X-Request-Id'));
  }

  function invalidResponse(response: Response, cause?: unknown): ApiError {
    return new ApiError({
      status: response.status,
      code: ErrorCode.INTERNAL_ERROR,
      message: defaultMessageForCode(ErrorCode.INTERNAL_ERROR),
      requestId: response.headers.get('X-Request-Id'),
      invalidResponse: true,
      cause,
    });
  }

  async function parseSuccess<T>(sent: Sent, schema?: z.ZodType<T>): Promise<T> {
    const { response } = sent;
    if (response.status === 204 || response.status === 205) return undefined as T;
    const text = await readText(sent);
    if (text.trim() === '') throw invalidResponse(response);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw invalidResponse(response, error);
    }
    if (!schema) return json as T;
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw invalidResponse(response, parsed.error);
    return parsed.data;
  }

  // ---------- 재발급 ----------

  /** 회전된 refresh 저장 — 실패하면 1번 더, 그래도 실패면 알리고 계속 (☑️Q4 A) */
  async function saveRotatedRefresh(storage: RefreshTokenStorage, token: string): Promise<void> {
    try {
      await storage.set(token);
    } catch {
      try {
        await storage.set(token);
      } catch (error) {
        config.onRefreshTokenSaveError?.(error);
      }
    }
  }

  async function refreshRequest(): Promise<RefreshOutcome> {
    const storage = transport.kind === RefreshTransport.BODY ? transport.storage : null;
    let storedToken: string | null = null;
    if (storage) {
      storedToken = await storage.get();
      if (!storedToken) return { ok: false, hadStoredToken: false };
    }
    const academyId = config.getActiveAcademyId?.() ?? null;
    const body: Record<string, unknown> = {};
    if (academyId !== null) body.academyId = academyId;

    for (let attempt = 0; ; attempt += 1) {
      if (storedToken) body.refreshToken = storedToken;
      const sent = await send('POST', REFRESH_PATH, { body }, false);
      const { response } = sent;
      if (response.ok) {
        const data = await parseSuccess(sent, RefreshResponseSchema);
        // COOKIE 앱에 토큰이 실리거나 BODY 앱에 토큰이 없으면 응답 오류 (옛 토큰은 이미 회전됨)
        if (data.refreshTransport !== transport.kind) throw invalidResponse(response);
        // 새 refresh를 받자마자 저장한다(회전 — 옛 토큰은 이미 쓴 것). 저장 전에 access를 쓰지 않는다
        if (storage && data.refreshToken) await saveRotatedRefresh(storage, data.refreshToken);
        tokens.setAccessToken(data.accessToken);
        if (academyId !== null && data.activeAcademyId !== academyId) {
          config.onActiveAcademyChanged?.(data.activeAcademyId);
        }
        return { ok: true };
      }
      const error = await toError(sent);
      if (
        error.status === 409 &&
        error.code === ErrorCode.AUTH_REFRESH_CONCURRENT &&
        attempt === 0
      ) {
        await sleep(concurrentDelay);
        if (storage) {
          // 그사이 다른 요청(다른 탭·웹뷰)이 회전했을 수 있다 → 새 값으로 다시 보낸다
          storedToken = await storage.get();
          if (!storedToken) return { ok: false, hadStoredToken: true };
        }
        continue;
      }
      if (error.status === 401) {
        tokens.clear();
        if (storage) await storage.delete();
        return { ok: false, hadStoredToken: storedToken !== null };
      }
      if (error.status === 403) {
        // CSRF 거부 등 (7.15.2). 로그아웃시키지 않는다. 만료된 access는 다시 보내지 않게 표시만 (R1-2·O-1)
        if (tokens.getAccessToken()) accessStale = true;
        throw new RefreshRejectedError(error);
      }
      throw error; // 5xx 등 — 로그인 만료가 아니다
    }
  }

  /** 재발급 단일화: 진행 중인 재발급이 있으면 그 결과를 같이 기다린다 */
  function refresh(): Promise<RefreshOutcome> {
    refreshInFlight ??= locks.run(REFRESH_LOCK_NAME, refreshRequest).finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  function notifyRejected(error: RefreshRejectedError): void {
    if (rejectedNotified) return;
    rejectedNotified = true;
    config.onRefreshRejected?.(error);
  }

  /** 사용 중 재발급 — 403 거부면 앱에 알리고(1번) 그대로 던진다 */
  async function refreshInUse(): Promise<RefreshOutcome> {
    try {
      return await refresh();
    } catch (error) {
      if (error instanceof RefreshRejectedError) notifyRejected(error);
      throw error;
    }
  }

  /** 거부 뒤 먼저 한 재발급이 401로 끝남 → 로그인 만료 (원요청은 보내지 않았으므로 오류를 만든다) */
  function sessionLostError(): ApiError {
    return new ApiError({
      status: 401,
      code: ErrorCode.AUTH_REQUIRED,
      message: defaultMessageForCode(ErrorCode.AUTH_REQUIRED),
      requestId: null,
    });
  }

  function expire(): void {
    tokens.clear();
    if (expiredNotified) return;
    expiredNotified = true;
    config.onSessionExpired?.({ showExpiredBanner: tokens.hasSignedInThisPage() });
  }

  // ---------- 요청 ----------

  async function request<T>(
    method: HttpMethod,
    path: string,
    options: RequestOptions<T> = {},
  ): Promise<T> {
    const canRefresh = !NO_REFRESH_PATHS.has(pathOnly(normalizePath(path)));
    let retried = false;
    for (;;) {
      if (accessStale && canRefresh && !retried) {
        // 거부된 뒤의 요청(다른 화면 이동·[다시 시도]): 만료된 access를 보내지 않고 재발급부터 (화면 2.8 "이동해 재발급이 성공하면 사라짐")
        retried = true;
        const outcome = await refreshInUse();
        if (!outcome.ok) {
          expire();
          throw sessionLostError();
        }
      }
      const tokenUsed = tokens.getAccessToken();
      const sent = await send(method, path, options as RequestOptions<unknown>, true);
      const { response } = sent;
      if (response.ok) return parseSuccess(sent, options.schema);

      const error = await toError(sent);
      if (response.status === 401 && canRefresh) {
        if (retried) {
          // 재발급 후 다시 보낸 요청도 401 → 무한 반복 없이 로그인 만료
          expire();
          throw error;
        }
        retried = true;
        const current = tokens.getAccessToken();
        if (current && current !== tokenUsed) continue; // 그 사이 다른 요청이 이미 재발급함
        const outcome = await refreshInUse();
        if (outcome.ok) continue;
        expire();
        throw error;
      }
      if (isAcademyStateError(error)) config.onAcademyStateError?.(error);
      throw error;
    }
  }

  async function start(): Promise<StartResult> {
    if (tokens.getAccessToken()) return { status: 'signed-in' };
    let outcome: RefreshOutcome;
    try {
      outcome = await refresh();
    } catch (error) {
      // 앱 시작 때 재발급이 CSRF 등으로 거부되면 로그인 화면으로 (7.15.2 — L-S8 규칙, 배너 없음)
      if (error instanceof RefreshRejectedError) {
        tokens.clear();
        return { status: 'signed-out', showExpiredBanner: false };
      }
      throw error;
    }
    if (outcome.ok) return { status: 'signed-in' };
    return {
      status: 'signed-out',
      showExpiredBanner: transport.kind === RefreshTransport.BODY && outcome.hadStoredToken,
    };
  }

  return {
    request,
    get: (path, options) => request('GET', path, options),
    post: (path, body, options) => request('POST', path, { ...options, body }),
    patch: (path, body, options) => request('PATCH', path, { ...options, body }),
    put: (path, body, options) => request('PUT', path, { ...options, body }),
    delete: (path, options) => request('DELETE', path, options),
    start,
    tokens,
  };
}
