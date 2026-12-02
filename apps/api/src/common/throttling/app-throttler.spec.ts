import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerStorageService, type ThrottlerLimitDetail } from '@nestjs/throttler';
import { ErrorCode } from '@academy/shared';

import { AppException } from '../errors/app-exception.js';
import {
  APP_THROTTLER,
  APP_THROTTLER_OPTIONS,
  AppThrottlerGuard,
  THROTTLE_NOT_CONFIGURED_MESSAGE,
  retryAfterSeconds,
} from './app-throttler.js';

class LimitedController {}
/** 키 생성에 쓰는 핸들러 (이름만 필요) */
const limitedHandler = function handler() {};

function httpContext(handler: () => void, res: { setHeader: ReturnType<typeof vi.fn> }): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => LimitedController,
    switchToHttp: () => ({ getRequest: () => ({ ip: '127.0.0.1', headers: {} }), getResponse: () => res }),
  } as unknown as ExecutionContext;
}

describe('AppThrottlerGuard', () => {
  it('모듈 옵션: 기본 헤더 끔, 기본 throttler 하나(수치 없음)', () => {
    expect(APP_THROTTLER_OPTIONS).toMatchObject({ setHeaders: false });
    const throttlers = (APP_THROTTLER_OPTIONS as { throttlers: { name: string; limit: unknown; ttl: unknown }[] }).throttlers;
    expect(throttlers.map((t) => t.name)).toEqual([APP_THROTTLER]);
    expect(() => (throttlers[0]!.limit as () => number)()).toThrow(THROTTLE_NOT_CONFIGURED_MESSAGE);
  });

  it('retryAfterSeconds: 올림, 최소 1', () => {
    expect(retryAfterSeconds({ timeToBlockExpire: 59.2 })).toBe(60);
    expect(retryAfterSeconds({ timeToBlockExpire: 0 })).toBe(1);
    expect(retryAfterSeconds({ timeToBlockExpire: -3 })).toBe(1);
    expect(retryAfterSeconds({ timeToBlockExpire: Number.NaN })).toBe(1);
  });

  async function setup(limit: number | undefined) {
    const reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: unknown) => {
      if (limit === undefined) return undefined;
      if (key === `THROTTLER:LIMIT${APP_THROTTLER}`) return limit;
      if (key === `THROTTLER:TTL${APP_THROTTLER}`) return 60_000;
      return undefined;
    });
    const storage = new ThrottlerStorageService();
    const guard = new AppThrottlerGuard(APP_THROTTLER_OPTIONS, storage, reflector);
    await guard.onModuleInit();
    return { guard, storage };
  }

  it('한도 안은 통과, 넘으면 Retry-After(초) + AppException(RATE_LIMITED), throttler 기본 헤더 없음', async () => {
    const { guard, storage } = await setup(2);
    const res = { setHeader: vi.fn() };
    const context = httpContext(limitedHandler, res);
    try {
      await expect(guard.canActivate(context)).resolves.toBe(true);
      await expect(guard.canActivate(context)).resolves.toBe(true);
      const error = await guard.canActivate(context).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe(ErrorCode.RATE_LIMITED);
      expect((error as AppException).getStatus()).toBe(429);
      expect(res.setHeader).toHaveBeenCalledTimes(1);
      const [name, value] = res.setHeader.mock.calls[0]!;
      expect(name).toBe('Retry-After');
      expect(value).toMatch(/^[1-9][0-9]*$/);
      expect(Number(value)).toBeLessThanOrEqual(60);
    } finally {
      storage.onApplicationShutdown();
    }
  });

  it('@Throttle 수치 없이 가드만 붙이면 오류 (제한 없음으로 조용히 통과하지 않음)', async () => {
    const { guard, storage } = await setup(undefined);
    try {
      await expect(guard.canActivate(httpContext(limitedHandler, { setHeader: vi.fn() }))).rejects.toThrow(
        THROTTLE_NOT_CONFIGURED_MESSAGE,
      );
    } finally {
      storage.onApplicationShutdown();
    }
  });

  it('throwThrottlingException 직접: detail의 timeToBlockExpire로 헤더', async () => {
    const { guard, storage } = await setup(1);
    const res = { setHeader: vi.fn() };
    const detail = { timeToBlockExpire: 12.1 } as ThrottlerLimitDetail;
    const exposed = guard as unknown as { throwThrottlingException: (c: ExecutionContext, d: ThrottlerLimitDetail) => Promise<void> };
    await expect(exposed.throwThrottlingException(httpContext(limitedHandler, res), detail)).rejects.toBeInstanceOf(AppException);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '13');
    storage.onApplicationShutdown();
  });
});
