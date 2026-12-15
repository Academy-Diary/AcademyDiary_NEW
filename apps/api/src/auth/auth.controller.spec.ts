import { RequestMethod } from '@nestjs/common';
import { HTTP_CODE_METADATA, GUARDS_METADATA, METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { CLASS_SERIALIZER_OPTIONS } from '@nestjs/common/serializer/class-serializer.constants.js';
import {
  AuthProduct,
  ErrorCode,
  type LoginRequest,
  LoginResponseSchema,
  LogoutRequestSchema,
  RefreshTransport,
  SessionResponseSchema,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';
import type { Response } from 'express';

import { AppException } from '../common/errors/app-exception.js';
import { summarizeErrorForLog } from '../common/logging/sanitize-error.js';
import { APP_THROTTLER, AppThrottlerGuard } from '../common/throttling/app-throttler.js';
import type { AuthContext } from './auth-context.js';
import { AuthController, LOGIN_THROTTLE } from './auth.controller.js';
import { type AuthService, type LoginOutcome, LoginRateLimitedException } from './auth.service.js';
import type { RefreshCookie } from './cookies.js';
import { ACADEMY_ROLES_KEY } from './decorators/academy-roles.js';
import { ADMIN_ONLY_KEY } from './decorators/admin-only.js';
import { ALLOW_ACADEMY_STATES_KEY } from './decorators/allow-academy-states.js';
import { IS_PUBLIC_KEY } from './decorators/public.js';

const BODY: LoginRequest = { loginId: 'daon_chief', password: 'secret1234', product: AuthProduct.WEB, refreshTransport: RefreshTransport.COOKIE };
const BASE = {
  accessToken: 'access.jwt.token',
  accessTokenExpiresAt: '2026-12-14T03:19:05.000Z',
  session: {
    user: { id: 6001, loginId: 'daon_chief', name: '김다온', status: UserStatus.ACTIVE, systemRole: SystemRole.USER },
    product: AuthProduct.WEB,
    state: SessionState.NO_ACADEMY,
    activeAcademy: null,
    memberships: [],
  },
};
const COOKIE_OUTCOME: LoginOutcome = {
  response: { ...BASE, refreshTransport: RefreshTransport.COOKIE, refreshToken: null, refreshTokenExpiresAt: null },
  cookie: { token: 'r'.repeat(43), maxAgeSeconds: 604_800 },
};

function setup() {
  const auth = {
    login: vi.fn().mockResolvedValue(COOKIE_OUTCOME),
    session: vi.fn().mockResolvedValue(BASE.session),
    logout: vi.fn().mockResolvedValue(undefined),
  };
  const cookie = { set: vi.fn(), clear: vi.fn() };
  const controller = new AuthController(auth as unknown as AuthService, cookie as unknown as RefreshCookie);
  const response = { setHeader: vi.fn() } as unknown as Response & { setHeader: ReturnType<typeof vi.fn> };
  return { controller, auth, cookie, response };
}

describe('AuthController.login (01-auth 3.1)', () => {
  it('라우트 메타데이터: POST auth/login, @Public, 200, AppThrottlerGuard + IP 1분 60회, 응답 스키마', () => {
    const handler = Object.getOwnPropertyDescriptor(AuthController.prototype, 'login')!.value as object;
    expect(Reflect.getMetadata(PATH_METADATA, AuthController)).toBe('auth');
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('login');
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(200);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([AppThrottlerGuard]);
    expect(LOGIN_THROTTLE).toEqual({ limit: 60, ttl: 60_000 });
    expect(Reflect.getMetadata(`THROTTLER:LIMIT${APP_THROTTLER}`, handler)).toBe(60);
    expect(Reflect.getMetadata(`THROTTLER:TTL${APP_THROTTLER}`, handler)).toBe(60_000);
    expect(Reflect.getMetadata(CLASS_SERIALIZER_OPTIONS, handler)).toEqual({ schema: LoginResponseSchema });
  });

  it('IP·ad_rt를 서비스로 넘기고, COOKIE면 Set-Cookie(원문·수명) 후 본문만 반환', async () => {
    const { controller, auth, cookie, response } = setup();
    const result = await controller.login(BODY, '203.0.113.5', 'old-cookie', response);
    expect(auth.login).toHaveBeenCalledExactlyOnceWith(BODY, { ip: '203.0.113.5', refreshCookie: 'old-cookie' });
    expect(cookie.set).toHaveBeenCalledExactlyOnceWith(response, 'r'.repeat(43), 604_800);
    expect(result).toBe(COOKIE_OUTCOME.response);
    expect(response.setHeader).not.toHaveBeenCalled();
  });

  it('COOKIE 응답이 스키마를 통과하지 못하면 쿠키를 붙이지 않고 직렬화 실패와 같은 오류(500) — QA A6a Y-2', async () => {
    const { controller, auth, cookie, response } = setup();
    const leaked = 'q'.repeat(43);
    auth.login.mockResolvedValueOnce({ ...COOKIE_OUTCOME, response: { ...COOKIE_OUTCOME.response, refreshToken: leaked } });
    const error = await controller.login(BODY, '203.0.113.5', undefined, response).catch((caught: unknown) => caught);
    expect(cookie.set).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).constructor).toBe(Error); // 전역 필터·로그 요약이 Nest 직렬화 실패와 같게 다룬다
    expect((error as Error).message).toMatch(/^Serialization failed: /);
    expect((error as Error).message).not.toContain(leaked);
    expect(summarizeErrorForLog(error).message).toBe((error as Error).message);
  });

  it('BODY면 쿠키를 쓰지 않는다', async () => {
    const { controller, auth, cookie, response } = setup();
    const outcome: LoginOutcome = {
      response: { ...BASE, refreshTransport: RefreshTransport.BODY, refreshToken: 'b'.repeat(43), refreshTokenExpiresAt: '2027-02-12T03:04:05.000Z' },
      cookie: null,
    };
    auth.login.mockResolvedValueOnce(outcome);
    expect(await controller.login({ ...BODY, refreshTransport: RefreshTransport.BODY }, undefined, undefined, response)).toBe(outcome.response);
    expect(cookie.set).not.toHaveBeenCalled();
    expect(cookie.clear).not.toHaveBeenCalled();
  });

  it('실패 카운터 차단이면 Retry-After(초)를 붙이고 같은 예외를 다시 던진다', async () => {
    const { controller, auth, cookie, response } = setup();
    const blocked = new LoginRateLimitedException(42);
    auth.login.mockRejectedValueOnce(blocked);
    await expect(controller.login(BODY, '203.0.113.5', undefined, response)).rejects.toBe(blocked);
    expect(response.setHeader).toHaveBeenCalledExactlyOnceWith('Retry-After', '42');
    expect(cookie.set).not.toHaveBeenCalled();
  });

  it('다른 오류(401 등)에는 Retry-After·쿠키가 없다', async () => {
    const { controller, auth, cookie, response } = setup();
    const invalid = new AppException(ErrorCode.AUTH_INVALID_CREDENTIALS);
    auth.login.mockRejectedValueOnce(invalid);
    await expect(controller.login(BODY, '203.0.113.5', undefined, response)).rejects.toBe(invalid);
    expect(response.setHeader).not.toHaveBeenCalled();
    expect(cookie.set).not.toHaveBeenCalled();
    expect(cookie.clear).not.toHaveBeenCalled();
  });
});

/** 라우트 메서드와 그 메타데이터 */
function route(name: 'session' | 'logout') {
  const handler = Object.getOwnPropertyDescriptor(AuthController.prototype, name)!.value as object;
  const meta = (key: string) => Reflect.getMetadata(key, handler) as unknown;
  return { handler, meta };
}

describe('AuthController.session (01-auth 3.4)', () => {
  it('라우트 메타데이터: GET auth/session, AuthGuard만(공개·학원·운영자 가드 없음 — QA A5 S-1), 요청 제한 없음, 세션 응답 스키마', () => {
    const { meta } = route('session');
    expect(meta(PATH_METADATA)).toBe('session');
    expect(meta(METHOD_METADATA)).toBe(RequestMethod.GET);
    for (const key of [IS_PUBLIC_KEY, ACADEMY_ROLES_KEY, ALLOW_ACADEMY_STATES_KEY, ADMIN_ONLY_KEY, GUARDS_METADATA, HTTP_CODE_METADATA]) {
      expect(meta(key), key).toBeUndefined();
    }
    for (const key of [IS_PUBLIC_KEY, ACADEMY_ROLES_KEY, ALLOW_ACADEMY_STATES_KEY, ADMIN_ONLY_KEY, GUARDS_METADATA]) {
      expect(Reflect.getMetadata(key, AuthController), `class ${key}`).toBeUndefined();
    }
    expect(meta(CLASS_SERIALIZER_OPTIONS)).toEqual({ schema: SessionResponseSchema });
  });

  it('가드가 만든 인증 컨텍스트를 그대로 서비스에 넘긴다', async () => {
    const { controller, auth } = setup();
    const ctx: AuthContext = {
      userId: 6001,
      sessionId: 3001,
      tokenAcademyId: 1001,
      product: AuthProduct.MOBILE,
      userStatus: UserStatus.ACTIVE,
      systemRole: SystemRole.USER,
    };
    expect(await controller.session(ctx)).toBe(BASE.session);
    expect(auth.session).toHaveBeenCalledExactlyOnceWith(ctx);
  });
});

describe('AuthController.logout (01-auth 3.5)', () => {
  it('라우트 메타데이터: POST auth/logout, @Public, 204, 본문 스키마, 응답 스키마·가드·요청 제한 없음', () => {
    const { meta } = route('logout');
    expect(meta(PATH_METADATA)).toBe('logout');
    expect(meta(METHOD_METADATA)).toBe(RequestMethod.POST);
    expect(meta(IS_PUBLIC_KEY)).toBe(true);
    expect(meta(HTTP_CODE_METADATA)).toBe(204);
    expect(meta(CLASS_SERIALIZER_OPTIONS)).toBeUndefined();
    expect(meta(GUARDS_METADATA)).toBeUndefined();
    const args = Object.values(Reflect.getMetadata(ROUTE_ARGS_METADATA, AuthController, 'logout') as Record<string, { schema?: unknown }>);
    expect(args.filter((arg) => arg.schema !== undefined).map((arg) => arg.schema)).toEqual([LogoutRequestSchema]);
  });

  it('쿠키를 먼저 지우고, 본문 refresh·ad_rt·Authorization을 서비스에 넘긴다 (본문은 void → 204)', async () => {
    const { controller, auth, cookie, response } = setup();
    const result = await controller.logout({ refreshToken: 'body-token' }, 'cookie-token', 'Bearer access', response);
    expect(result).toBeUndefined();
    expect(cookie.clear).toHaveBeenCalledExactlyOnceWith(response);
    expect(auth.logout).toHaveBeenCalledExactlyOnceWith({ bodyRefreshToken: 'body-token', refreshCookie: 'cookie-token', authorization: 'Bearer access' });
    expect(cookie.clear.mock.invocationCallOrder[0]!).toBeLessThan(auth.logout.mock.invocationCallOrder[0]!);
    expect(cookie.set).not.toHaveBeenCalled();
  });

  it('빈 본문({})·쿠키·헤더 없음도 쿠키를 지운다', async () => {
    const { controller, auth, cookie, response } = setup();
    await controller.logout({}, undefined, undefined, response);
    expect(cookie.clear).toHaveBeenCalledOnce();
    expect(auth.logout).toHaveBeenCalledExactlyOnceWith({ bodyRefreshToken: undefined, refreshCookie: undefined, authorization: undefined });
  });

  it('서비스 오류(DB 등)에도 쿠키는 이미 지웠고, 오류는 그대로 올린다(204로 숨기지 않음)', async () => {
    const { controller, auth, cookie, response } = setup();
    const failure = new Error('db down');
    auth.logout.mockRejectedValueOnce(failure);
    await expect(controller.logout({}, 'cookie-token', undefined, response)).rejects.toBe(failure);
    expect(cookie.clear).toHaveBeenCalledExactlyOnceWith(response);
  });
});
