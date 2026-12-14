import { HTTP_CODE_METADATA, GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { CLASS_SERIALIZER_OPTIONS } from '@nestjs/common/serializer/class-serializer.constants.js';
import {
  AuthProduct,
  ErrorCode,
  type LoginRequest,
  LoginResponseSchema,
  RefreshTransport,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';
import type { Response } from 'express';

import { AppException } from '../common/errors/app-exception.js';
import { summarizeErrorForLog } from '../common/logging/sanitize-error.js';
import { APP_THROTTLER, AppThrottlerGuard } from '../common/throttling/app-throttler.js';
import { AuthController, LOGIN_THROTTLE } from './auth.controller.js';
import { type AuthService, type LoginOutcome, LoginRateLimitedException } from './auth.service.js';
import type { RefreshCookie } from './cookies.js';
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
  const auth = { login: vi.fn().mockResolvedValue(COOKIE_OUTCOME) };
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
