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
 *   그 재발급을 기다린 원요청은 **다시 보내지 않고** ActiveAcademyChangedError로 끝낸다(QA F1 Z-2 — 다른 학원에 반영 방지).
 *   로그인·전환도 `markAcademyChanged`로 같은 순번을 올린다(QA F2a Y-2).
 * - 재발급 도중 전환되면 그 재발급의 access(옛 학원)는 버리고 회전된 refresh만 저장한다. 도중 로그인(`beginNewSession`)되면
 *   결과를 모두 버린다(실패 포함) — 새 토큰을 옛 토큰으로 덮거나 지우지 않게(agy 리뷰 High·M2-2).
 * - 로그인·로그아웃은 `begin…`~`end…`로 감싼다: 진행 중인 재발급을 기다리고 그동안 새 재발급을 시작하지 않는다.
 *   로그아웃 중엔 새 요청도 보내지 않는다. 그 전에 시작한 요청은 401 처리 어디서든 알림 없이 끝낸다(Y-1·M2-1·M2-3·M2-4).
 * - BODY 삭제 실패 표시(`SignOutMarker`)가 있으면 재발급은 저장된 refresh를 쓰지 않고 지운다(사용자 결정 S-2).
 * - 429 등 실패 응답의 `Retry-After` → `ApiError.retryAfterSeconds`(01-auth 6.1).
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
  ActiveAcademyChangedError,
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
const LOGOUT_PATH = '/auth/logout';
const NO_REFRESH_PATHS = new Set(['/auth/login', REFRESH_PATH, LOGOUT_PATH]);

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
   * 토큰 값은 넘기지 않는다. 로그인 응답의 refresh 저장 실패도 같다(1-1 화면 F-3).
   */
  onRefreshTokenSaveError?: (error: unknown) => void;
  /**
   * BODY: 저장소 삭제가 2번(1회 재시도) 실패함(로그아웃·재발급 401). 흐름은 계속한다(F2 Q4) — 앱은 로그만 남긴다.
   * 삭제 실패 표시가 남아 다음 시작은 그 refresh를 쓰지 않는다(S-2)
   */
  onRefreshTokenDeleteError?: (error: unknown) => void;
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
  /** 이 앱의 refresh 전달 방식 — 로그인 요청의 `refreshTransport`·로그아웃 처리가 이 값을 따른다 */
  readonly transport: RefreshTransportConfig;
  /**
   * BODY: refresh 저장(실패 시 1번 더 → 그래도 실패면 삭제 실패 표시를 세우고 `onRefreshTokenSaveError`, throw 안 함).
   * 성공하면 표시를 지운다. COOKIE는 아무것도 안 함. 저장했으면 true
   */
  saveRefreshToken(token: string): Promise<boolean>;
  /**
   * BODY: refresh 삭제(실패 시 1번 더 → 그래도 실패면 삭제 실패 표시(S-2) + `onRefreshTokenDeleteError`, throw 안 함).
   * COOKIE는 아무것도 안 함. 지웠으면 true
   */
  deleteRefreshToken(): Promise<boolean>;
  /**
   * 활성 학원(또는 사용자)이 바뀜 — 전환 직후 부른다. 그 전에 시작한 요청은 새 토큰으로 다시 보내지 않는다(Z-2, QA F2a Y-2).
   * 받은 학원 id는 앱의 `getActiveAcademyId`가 같은 값을 돌려줄 때까지 재발급 본문에 우선 쓴다(agy L2-5)
   */
  markAcademyChanged(activeAcademyId: number | null): void;
  /**
   * 로그인 요청을 보내기 **전에** 부른다(agy M2-3): 진행 중인 재발급(옛 세션)의 결과를 모두 버리게 하고 끝날 때까지 기다린다.
   * `endNewSession`까지 새 재발급을 시작하지 않는다 → 옛 세션 재발급이 새 로그인의 쿠키·refresh·access를 덮거나 지우지 않는다
   */
  beginNewSession(): Promise<void>;
  /** 로그인 끝: 성공이면 활성 학원 id를 넘긴다(`markAcademyChanged`), 실패면 인자 없이. 새 재발급 막기를 푼다 */
  endNewSession(activeAcademyId?: number | null): void;
  /**
   * 로그아웃 시작 (QA F2a Y-1·agy M2-4): 진행 중인 재발급의 결과를 버리게 하고 끝날 때까지 기다린다.
   * `endSignOut`까지 새 재발급·새 요청(로그아웃 요청 제외)은 보내지 않고 401 `AUTH_REQUIRED`로 끝난다(L-S8 알림 없음)
   */
  beginSignOut(): Promise<void>;
  /** 로그아웃 끝(성공·실패 모두) — 막기를 푼다 */
  endSignOut(): void;
  /** 로그아웃·로그인이 시작될 때마다 바뀌는 값 — 전환 응답을 넣기 전에 그사이 세션이 바뀌었는지 볼 때(agy M2-4) */
  authEpoch(): number;
}

type RefreshOutcome =
  | { ok: true }
  | { ok: false; hadStoredToken: boolean }
  /** 재발급 중 로그아웃·새 로그인이 시작돼 결과를 버림 */
  | { ok: false; discarded: true };

const DISCARDED: RefreshOutcome = { ok: false, discarded: true };

/** 저장소 작업을 1번 더 해 본다 (☑️Q4 A·F-3). 2번 다 실패하면 마지막 오류 */
async function withOneRetry(
  operation: () => Promise<void>,
): Promise<{ ok: true } | { ok: false; error: unknown }> {
  try {
    await operation();
    return { ok: true };
  } catch {
    try {
      await operation();
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  }
}

/** 앱의 로그 콜백 — 콜백이 던져도 흐름(표시·만료 전이·로그아웃)을 막지 않는다 (agy L2-1) */
function notify(callback: ((error: unknown) => void) | undefined, error: unknown): void {
  try {
    callback?.(error);
  } catch {
    // 무시
  }
}

/** 표시 저장소 호출 — 실패해도 흐름을 막지 않는다 */
function tryMarker<T>(action: () => T, fallback: T): T {
  try {
    return action();
  } catch {
    return fallback;
  }
}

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
   * 재발급으로 활성 학원이 바뀐 횟수 (Z-2). 요청은 시작할 때 값을 기억하고, 보내기 직전 값이 다르면 보내지 않는다
   * → 재발급을 기다린 원요청·다른 요청이 재발급한 뒤의 재시도가 새 학원 토큰으로 나가지 않는다.
   */
  let academyChangeSeq = 0;
  let changedAcademyId: number | null = null;
  /** 로그아웃 시작 횟수 (Y-1). 재발급·요청은 시작 때 값을 기억하고, 바뀌었으면 결과를 버린다 */
  let signOutEpoch = 0;
  /** 새 로그인 횟수. 재발급·요청은 시작 때 값을 기억하고, 바뀌었으면(옛 세션) 결과를 버린다 */
  let sessionSeq = 0;
  /** 로그아웃·로그인 진행 중 — 새 재발급을 시작하지 않는다(agy M2-1·M2-3·M2-4). 로그아웃 중엔 새 요청도 막는다 */
  let signingOut = 0;
  let newSessionsPending = 0;
  /** `markAcademyChanged`로 받은 학원 — 앱 값이 따라올 때까지 재발급 본문에 우선 (L2-5). undefined = 없음 */
  let academyOverride: number | null | undefined;
  const marker = transport.kind === RefreshTransport.BODY ? transport.signOutMarker : undefined;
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
    return apiErrorFromResponse(
      response.status,
      json,
      response.headers.get('X-Request-Id'),
      response.headers.get('Retry-After'),
    );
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

  /**
   * 저장소 작업 결과로 삭제 실패 표시를 맞춘다: 성공 → 지움, 실패 → **먼저** 세우고 알림(L2-1).
   * 표시 저장까지 실패하면 할 수 있는 것이 없다(한계)
   */
  async function storageOp(
    operation: () => Promise<void>,
    onError: ((error: unknown) => void) | undefined,
  ): Promise<boolean> {
    const result = await withOneRetry(operation);
    if (marker) tryMarker(() => (result.ok ? marker.clear() : marker.set()), undefined);
    if (!result.ok) notify(onError, result.error);
    return result.ok;
  }

  /**
   * refresh 저장(회전·로그인) — 실패하면 1번 더, 그래도 실패면 알리고 계속 (☑️Q4 A).
   * 실패면 표시를 세운다(L2-3): 저장소에 남은 옛 값(이미 쓴 것·이전 사용자 것)을 다음 재발급이 쓰지 않고 지운다
   * → 그때 로그인 화면으로 간다(옛 값으로 보내면 어차피 401이거나 다른 세션이다)
   */
  function saveRefresh(storage: RefreshTokenStorage, token: string): Promise<boolean> {
    return storageOp(() => storage.set(token), config.onRefreshTokenSaveError);
  }

  /** refresh 삭제 — 2번 실패하면 삭제 실패 표시를 남기고 알린다(S-2) */
  function deleteRefresh(storage: RefreshTokenStorage): Promise<boolean> {
    return storageOp(() => storage.delete(), config.onRefreshTokenDeleteError);
  }

  /** 재발급 본문의 활성 학원 — 전환·로그인으로 받은 값을 앱 값이 따라올 때까지 우선 (L2-5) */
  function activeAcademyForRefresh(): number | null {
    const fromApp = config.getActiveAcademyId?.() ?? null;
    if (academyOverride === undefined || fromApp === academyOverride) {
      academyOverride = undefined; // 앱 값이 따라옴
      return fromApp;
    }
    return academyOverride;
  }

  async function refreshRequest(): Promise<RefreshOutcome> {
    const storage = transport.kind === RefreshTransport.BODY ? transport.storage : null;
    const epochAtStart = signOutEpoch;
    const sessionAtStart = sessionSeq;
    const seqAtStart = academyChangeSeq;
    /** 그사이 로그아웃(Y-1)·새 로그인이 시작됨 → 결과를 버린다(지운·새 토큰을 옛 토큰으로 덮지 않게) */
    const superseded = () => signOutEpoch !== epochAtStart || sessionSeq !== sessionAtStart;
    let storedToken: string | null = null;
    if (storage) {
      if (marker && tryMarker(() => marker.isSet(), false)) {
        // 로그아웃 때 지우지 못한 refresh — 쓰지 않고 지운 뒤 로그인 화면(배너 없음, 사용자가 로그아웃했으므로)
        await deleteRefresh(storage);
        return { ok: false, hadStoredToken: false };
      }
      storedToken = await storage.get();
      if (!storedToken) return { ok: false, hadStoredToken: false };
    }
    const academyId = activeAcademyForRefresh();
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
        if (superseded()) return DISCARDED;
        // 새 refresh를 받자마자 저장한다(회전 — 옛 토큰은 이미 쓴 것). 저장 전에 access를 쓰지 않는다
        if (storage && data.refreshToken) await saveRefresh(storage, data.refreshToken);
        // 저장 중 시작됨: 로그아웃·로그인은 이 재발급이 끝난 뒤 저장소를 지우거나 덮으므로 access만 버린다
        if (superseded()) return DISCARDED;
        // 그사이 전환됨: 같은 세션의 회전이라 refresh는 저장했고, 옛 학원 access로 전환 토큰을 덮지 않는다.
        // 기다린 원요청은 Z-2로 끝나고, 전환 뒤 요청은 전환 토큰을 그대로 쓴다
        if (academyChangeSeq !== seqAtStart) return { ok: true };
        tokens.setAccessToken(data.accessToken);
        if (academyId !== null && data.activeAcademyId !== academyId) {
          // 순번을 먼저 올린다 → 콜백 안에서 새로 시작하는 요청(세션 재조회)은 막히지 않는다
          markAcademyChanged(data.activeAcademyId);
          config.onActiveAcademyChanged?.(data.activeAcademyId);
        }
        return { ok: true };
      }
      const error = await toError(sent);
      // 그사이 로그아웃·로그인 → 실패도 버린다: 옛 세션의 401로 새 로그인 토큰을 지우거나 만료(L-S8)로 보내지 않게 (M2-2)
      if (superseded()) return DISCARDED;
      if (
        error.status === 409 &&
        error.code === ErrorCode.AUTH_REFRESH_CONCURRENT &&
        attempt === 0
      ) {
        await sleep(concurrentDelay);
        // 기다리는 사이 로그아웃·로그인이 시작됐으면 다시 보내지 않는다(옛 세션 refresh로 새 값을 회전시키지 않게)
        if (superseded()) return DISCARDED;
        if (storage) {
          // 그사이 다른 요청(다른 탭·웹뷰)이 회전했을 수 있다 → 새 값으로 다시 보낸다
          storedToken = await storage.get();
          if (!storedToken) return { ok: false, hadStoredToken: true };
        }
        continue;
      }
      if (error.status === 401) {
        tokens.clear();
        // 삭제 실패가 만료 전이(L-S8·로그인 화면)를 막지 않게 — 1번 더 → 알림 + 삭제 실패 표시 (agy 리뷰 Medium)
        if (storage) await deleteRefresh(storage);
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

  function markAcademyChanged(activeAcademyId: number | null): void {
    academyChangeSeq += 1;
    changedAcademyId = activeAcademyId;
    academyOverride = activeAcademyId;
  }

  /** 진행 중인 재발급이 저장소 쓰기를 마칠 때까지 (결과는 superseded로 버려진다) */
  async function settleRefresh(): Promise<void> {
    await refreshInFlight?.catch(() => undefined);
  }

  async function beginSignOut(): Promise<void> {
    signOutEpoch += 1;
    signingOut += 1;
    academyOverride = undefined;
    await settleRefresh(); // 그 뒤 로그아웃이 지운다
  }

  function endSignOut(): void {
    signingOut = Math.max(0, signingOut - 1);
  }

  async function beginNewSession(): Promise<void> {
    sessionSeq += 1;
    newSessionsPending += 1;
    // 옛 세션 재발급의 응답(쿠키 회전·401 쿠키 삭제)이 로그인 응답보다 먼저 끝나게 한다(M2-3)
    await settleRefresh();
  }

  function endNewSession(activeAcademyId?: number | null): void {
    // 순번을 먼저 올린다 → 로그인 전에 시작한 요청은 새 토큰으로 다시 보내지 않는다(Y-2)
    if (activeAcademyId !== undefined) markAcademyChanged(activeAcademyId);
    newSessionsPending = Math.max(0, newSessionsPending - 1);
  }

  /** 재발급 단일화: 진행 중인 재발급이 있으면 그 결과를 같이 기다린다. 로그아웃·로그인 중엔 새로 시작하지 않는다 */
  function refresh(): Promise<RefreshOutcome> {
    if (!refreshInFlight && (signingOut > 0 || newSessionsPending > 0)) {
      return Promise.resolve(DISCARDED);
    }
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
    const normalized = pathOnly(normalizePath(path));
    const canRefresh = !NO_REFRESH_PATHS.has(normalized);
    // 로그아웃 진행 중 새 요청(포커스 재조회·폴링 등)은 보내지 않는다 — 로그아웃 요청만 (M2-4)
    if (signingOut > 0 && normalized !== LOGOUT_PATH) throw sessionLostError();
    const seqAtStart = academyChangeSeq;
    const epochAtStart = signOutEpoch;
    const sessionAtStart = sessionSeq;
    /**
     * 이 요청이 시작된 뒤 바뀐 것이 있으면 끝낸다 — 401 처리 경로 어디서든 expire보다 먼저 본다(agy Gemini Medium·M2-1·M2-2).
     * - 로그아웃·새 로그인(또는 기다린 재발급이 그래서 버려짐) → `lost`를 L-S8 알림 없이 던진다(사용자가 함, Y-1)
     * - 활성 학원 변경(재발급·전환·로그인) → ActiveAcademyChangedError (Z-2) — 새 토큰으로 보내거나 지우지 않는다
     */
    const stopIfChanged = (lost: ApiError, outcome?: RefreshOutcome): void => {
      if (
        signOutEpoch !== epochAtStart ||
        sessionSeq !== sessionAtStart ||
        (outcome !== undefined && 'discarded' in outcome)
      ) {
        throw lost;
      }
      if (academyChangeSeq !== seqAtStart) throw new ActiveAcademyChangedError(changedAcademyId);
    };
    let retried = false;
    for (;;) {
      if (accessStale && canRefresh && !retried) {
        // 거부된 뒤의 요청(다른 화면 이동·[다시 시도]): 만료된 access를 보내지 않고 재발급부터 (화면 2.8 "이동해 재발급이 성공하면 사라짐")
        retried = true;
        const outcome = await refreshInUse();
        if (!outcome.ok) {
          stopIfChanged(sessionLostError(), outcome);
          expire();
          throw sessionLostError();
        }
      }
      stopIfChanged(sessionLostError());
      const tokenUsed = tokens.getAccessToken();
      const sent = await send(method, path, options as RequestOptions<unknown>, true);
      const { response } = sent;
      if (response.ok) return parseSuccess(sent, options.schema);

      const error = await toError(sent);
      if (response.status === 401 && canRefresh) {
        stopIfChanged(error);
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
        stopIfChanged(error, outcome);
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
    if ('discarded' in outcome) {
      // 로그인·로그아웃이 이 재발급을 버림 → 그 결과(지금 토큰)를 따른다. 먼저 끝난 로그인을 되돌리지 않게 (L2-4)
      return tokens.getAccessToken()
        ? { status: 'signed-in' }
        : { status: 'signed-out', showExpiredBanner: false };
    }
    return {
      status: 'signed-out',
      showExpiredBanner:
        transport.kind === RefreshTransport.BODY &&
        'hadStoredToken' in outcome &&
        outcome.hadStoredToken,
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
    transport,
    saveRefreshToken: (token) =>
      transport.kind === RefreshTransport.BODY
        ? saveRefresh(transport.storage, token)
        : Promise.resolve(false),
    deleteRefreshToken: () =>
      transport.kind === RefreshTransport.BODY
        ? deleteRefresh(transport.storage)
        : Promise.resolve(false),
    markAcademyChanged,
    beginNewSession,
    endNewSession,
    beginSignOut,
    endSignOut,
    authEpoch: () => signOutEpoch + sessionSeq,
  };
}
