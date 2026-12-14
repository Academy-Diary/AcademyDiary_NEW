import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthProduct, ErrorCode, SystemRole, UserStatus } from '@academy/shared';

import { AppException } from '../../common/errors/app-exception.js';
import { createRequestContext, getRequestContextOf, attachRequestContext } from '../../common/request-context/request-context.js';
import type { AppConfig } from '../../config/app-config.js';
import type { Database } from '../../db/database.js';
import { getAuthContext } from '../auth-context.js';
import { Public } from '../decorators/public.js';
import { type AuthSessionRecord, findAuthSession } from '../session/auth-session.repository.js';
import { AccessTokenService } from '../tokens/access-token.service.js';
import { AuthGuard, isUsableSession, readBearerToken } from './auth.guard.js';

vi.mock('../session/auth-session.repository.js', () => ({ findAuthSession: vi.fn() }));
const lookup = vi.mocked(findAuthSession);

const NOW = new Date('2026-12-10T03:00:00.000Z');
const tokens = new AccessTokenService({
  auth: { jwtAccessSecret: 'unit-test-jwt-access-secret-0123456789abcdef', accessTokenTtlSeconds: 900 },
} as unknown as AppConfig);
const guard = new AuthGuard(new Reflector(), tokens, {} as Database);

class Routes {
  @Public()
  open() {}
  closed() {}
}
@Public()
class PublicRoutes {
  any() {}
}

/** `[클래스, 메서드 이름]`의 라우트로 들어온 요청 */
function contextOf(request: object, [cls, name]: [new () => object, string] = [Routes, 'closed']): ExecutionContext {
  return {
    getHandler: () => (cls.prototype as Record<string, unknown>)[name],
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const requestWith = (authorization?: string) => {
  const request = { headers: authorization === undefined ? {} : { authorization } };
  attachRequestContext(request, createRequestContext());
  return request;
};

const SESSION: AuthSessionRecord = {
  userId: 12, product: AuthProduct.MOBILE, expiresAt: new Date(NOW.getTime() + 60_000), revokedAt: null,
  userStatus: UserStatus.ACTIVE, systemRole: SystemRole.USER,
};

async function codeOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(() => null, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppException);
  return (error as AppException).code;
}

describe('AuthGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    lookup.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('@Public(메서드·클래스)이면 헤더·DB를 보지 않고 통과', async () => {
    await expect(guard.canActivate(contextOf(requestWith(), [Routes, 'open']))).resolves.toBe(true);
    await expect(guard.canActivate(contextOf(requestWith(), [PublicRoutes, 'any']))).resolves.toBe(true);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('Bearer 토큰이 없으면 401 AUTH_REQUIRED (DB 조회 없음), 방식 이름은 대소문자 무시', async () => {
    for (const header of [undefined, '', 'Basic dXNlcjpwdw==', 'Bearer', 'Bearer ', 'Bearer a b', 'Token abc']) {
      expect(await codeOf(guard.canActivate(contextOf(requestWith(header))))).toBe(ErrorCode.AUTH_REQUIRED);
    }
    expect(lookup).not.toHaveBeenCalled();
    // 방식 이름은 대소문자 무시, 토큰은 한 덩어리만
    expect(readBearerToken('Bearer abc.def')).toBe('abc.def');
    expect(readBearerToken('bearer  abc')).toBe('abc');
    expect(readBearerToken('BearerX abc')).toBeNull();
  });

  it('토큰 만료 → AUTH_TOKEN_EXPIRED, 서명 오류 → AUTH_TOKEN_INVALID (DB 조회 없음)', async () => {
    const expired = (await tokens.issue({ userId: 12, sessionId: 34, academyId: null }, new Date(NOW.getTime() - 3_600_000))).token;
    expect(await codeOf(guard.canActivate(contextOf(requestWith(`Bearer ${expired}`))))).toBe(ErrorCode.AUTH_TOKEN_EXPIRED);
    expect(await codeOf(guard.canActivate(contextOf(requestWith(`Bearer ${expired}x`))))).toBe(ErrorCode.AUTH_TOKEN_INVALID);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('isUsableSession: 없음·sub 불일치·폐기·만료(경계 포함)·탈퇴는 거부, 동의 대기는 통과', () => {
    const at = (ms: number) => new Date(NOW.getTime() + ms);
    expect(isUsableSession(SESSION, 12, NOW)).toBe(true);
    expect(isUsableSession({ ...SESSION, userStatus: UserStatus.PENDING_CONSENT }, 12, NOW)).toBe(true);
    expect(isUsableSession(null, 12, NOW)).toBe(false);
    expect(isUsableSession(SESSION, 13, NOW)).toBe(false);
    expect(isUsableSession({ ...SESSION, revokedAt: at(-1000) }, 12, NOW)).toBe(false);
    expect(isUsableSession({ ...SESSION, expiresAt: NOW }, 12, NOW)).toBe(false);
    expect(isUsableSession({ ...SESSION, expiresAt: at(1) }, 12, NOW)).toBe(true);
    expect(isUsableSession({ ...SESSION, userStatus: UserStatus.WITHDRAWN }, 12, NOW)).toBe(false);
  });

  it('세션을 쓸 수 없으면 401 AUTH_SESSION_REVOKED, 컨텍스트 없음', async () => {
    const { token } = await tokens.issue({ userId: 12, sessionId: 34, academyId: 5 });
    for (const session of [null, { ...SESSION, userId: 99 }, { ...SESSION, userStatus: UserStatus.WITHDRAWN }]) {
      lookup.mockResolvedValueOnce(session);
      const request = requestWith(`Bearer ${token}`);
      expect(await codeOf(guard.canActivate(contextOf(request)))).toBe(ErrorCode.AUTH_SESSION_REVOKED);
      expect(getAuthContext(request)).toBeUndefined();
    }
  });

  it('통과: sid로 조회, 컨텍스트 = 토큰의 id·aid + DB의 제품·상태·시스템 역할, 접근 로그 userId', async () => {
    const { token } = await tokens.issue({ userId: 12, sessionId: 34, academyId: 5 });
    lookup.mockResolvedValueOnce({ ...SESSION, userStatus: UserStatus.PENDING_CONSENT, systemRole: SystemRole.ADMIN });
    const request = requestWith(`Bearer ${token}`);
    await expect(guard.canActivate(contextOf(request))).resolves.toBe(true);
    expect(lookup).toHaveBeenCalledWith(expect.anything(), 34);
    expect(getAuthContext(request)).toEqual({
      userId: 12,
      sessionId: 34,
      tokenAcademyId: 5,
      product: AuthProduct.MOBILE,
      userStatus: UserStatus.PENDING_CONSENT,
      systemRole: SystemRole.ADMIN,
    });
    expect(getRequestContextOf(request)?.userId).toBe(12);
  });
});
