/**
 * 인증 동작 — 로그인·학원 전환·로그아웃 (01-auth 3.1·3.3·3.5, 1-1 계획 3.2).
 * 쿼리 캐시 처리는 앱이 한다: 로그인 = 돌려준 session을 세션 캐시에, 전환 = `queryClient.clear()` 뒤 캐시,
 * 로그아웃 = 캐시 삭제 → 로그인 화면. 이 함수들은 토큰·저장소만 다룬다.
 */
import {
  ErrorCode,
  LoginResponseSchema,
  RefreshTransport,
  SwitchAcademyResponseSchema,
  type AuthProduct,
  type SessionResponse,
} from '@academy/shared';

import type { ApiClient } from '../http/client.js';
import { ApiError, defaultMessageForCode, isApiError } from '../http/errors.js';

export const LOGIN_PATH = '/auth/login';
export const SWITCH_ACADEMY_PATH = '/auth/switch-academy';
export const LOGOUT_PATH = '/auth/logout';

export interface LoginInput {
  loginId: string;
  password: string;
  /** 앱 고정값: web = WEB, mobile-web = MOBILE (01-auth 2.1) */
  product: AuthProduct;
}

/** 응답의 전송 방식이 이 앱과 다름 (COOKIE 앱에 토큰이 실림 등) → L-S3a와 같은 응답 오류 */
function transportMismatch(): ApiError {
  return new ApiError({
    status: 200,
    code: ErrorCode.INTERNAL_ERROR,
    message: defaultMessageForCode(ErrorCode.INTERNAL_ERROR),
    requestId: null,
    invalidResponse: true,
  });
}

/**
 * 로그인. 아이디는 앞뒤 공백만 지우고(화면 4.1) 그 밖 검사는 서버가 한다. 401은 재발급하지 않는다(제외 경로).
 * BODY: refresh를 먼저 저장(실패 시 1번 더, 그래도 실패면 `onRefreshTokenSaveError` 후 계속 — F-3) → access 저장.
 * 실패는 ApiError 등을 그대로 던진다(429면 `retryAfterSeconds`).
 */
export async function login(api: ApiClient, input: LoginInput): Promise<SessionResponse> {
  // 요청을 보내기 전에: 진행 중인 옛 세션 재발급의 결과를 버리게 하고 끝날 때까지 기다리며, 끝날 때까지 새 재발급을 막는다
  // → 옛 세션 응답(쿠키 회전·삭제, refresh 저장, access)이 새 로그인을 덮거나 지우지 않는다 (agy High·M2-1·M2-3)
  await api.beginNewSession();
  let ended = false;
  try {
    const data = await api.post(
      LOGIN_PATH,
      {
        loginId: input.loginId.trim(),
        password: input.password,
        product: input.product,
        refreshTransport: api.transport.kind,
      },
      { schema: LoginResponseSchema },
    );
    if (data.refreshTransport !== api.transport.kind) throw transportMismatch();
    if (data.refreshToken !== null) await api.saveRefreshToken(data.refreshToken);
    // 그 전에 시작한 요청은 새 토큰으로 다시 보내지 않는다(Y-2) — access를 넣기 전에 순번을 올린다
    api.endNewSession(data.session.activeAcademy?.academyId ?? null);
    ended = true;
    api.tokens.setAccessToken(data.accessToken);
    return data.session;
  } finally {
    if (!ended) api.endNewSession();
  }
}

/** 전환 응답을 받기 전에 로그아웃·다른 로그인이 시작됨 → 토큰을 넣지 않는다 (M2-4) */
function switchSuperseded(): ApiError {
  return new ApiError({
    status: 401,
    code: ErrorCode.AUTH_REQUIRED,
    message: defaultMessageForCode(ErrorCode.AUTH_REQUIRED),
    requestId: null,
  });
}

/**
 * 학원 전환. 성공하면 access를 바꾸고 새 session을 돌려준다(refresh는 회전하지 않음).
 * 404 `NOT_FOUND`·409 `ACADEMY_NOT_SELECTABLE`은 그대로 던진다 — 앱이 문구 + 세션 재조회(화면 4.3).
 * 응답 전에 로그아웃·로그인이 시작되면 토큰을 넣지 않고 401 `AUTH_REQUIRED`(M2-4).
 */
export async function switchAcademy(api: ApiClient, academyId: number): Promise<SessionResponse> {
  const epoch = api.authEpoch();
  const data = await api.post(
    SWITCH_ACADEMY_PATH,
    { academyId },
    { schema: SwitchAcademyResponseSchema },
  );
  if (api.authEpoch() !== epoch) throw switchSuperseded();
  // 전환 전에 보낸 요청이 401 뒤 새 학원 토큰으로 다시 나가지 않게 (Z-2, QA F2a Y-2)
  api.markAcademyChanged(data.session.activeAcademy?.academyId ?? null);
  api.tokens.setAccessToken(data.accessToken);
  return data.session;
}

/** 서버가 로그아웃을 받아들인 것으로 볼 결과: 2xx(본문이 이상해도), 401(이미 풀림 — 화면 6장) */
function isLoggedOutResult(error: unknown): boolean {
  return isApiError(error) && (error.status === 401 || error.status < 300);
}

/**
 * 로그아웃 (화면 6장).
 * - COOKIE(웹·셸 밖): 실패(네트워크·시간 초과·5xx·403)면 **로그인 상태를 유지**하고 오류를 던진다 — 앱이 배너.
 * - BODY(셸): 저장된 refresh를 본문으로 보내고, 결과와 상관없이 access·저장소를 지운다(throw 안 함).
 *   저장소 삭제 실패는 1번 더 → `onRefreshTokenDeleteError` + 삭제 실패 표시 → 다음 시작 때 그 refresh를 쓰지 않음(사용자 결정 S-2).
 * - 둘 다 `beginSignOut`~`endSignOut`으로 감싼다: 진행 중인 재발급을 버리고, 로그아웃 동안 새 재발급·요청을 막아
 *   로그아웃 뒤에 토큰·표시가 되살아나거나 지워지지 않게 한다(QA F2a Y-1·agy M2-4).
 */
export async function logout(api: ApiClient): Promise<void> {
  await api.beginSignOut();
  try {
    await signOut(api);
  } finally {
    api.endSignOut();
  }
}

async function signOut(api: ApiClient): Promise<void> {
  const { transport } = api;
  if (transport.kind === RefreshTransport.BODY) {
    let refreshToken: string | null = null;
    try {
      refreshToken = await transport.storage.get();
    } catch {
      refreshToken = null; // 읽지 못해도 Bearer의 sid로 서버가 세션을 찾는다(3.5)
    }
    try {
      await api.post(LOGOUT_PATH, refreshToken ? { refreshToken } : {});
    } catch {
      // 셸은 실패해도 로그아웃 처리 (화면 6장)
    }
    api.tokens.clear();
    await api.deleteRefreshToken();
    return;
  }
  try {
    await api.post(LOGOUT_PATH, {});
  } catch (error) {
    if (!isLoggedOutResult(error)) throw error;
  }
  api.tokens.clear();
}
