/**
 * 요청 제한 기반 (00-common 14장, 0-5 계획 4.4). `@nestjs/throttler` 6.8.0, 저장소는 메모리(로컬 단일 인스턴스).
 *
 * - **전역 가드는 두지 않는다**(14장 "전역 기본 제한 없음"). 제한할 경로에만
 *   `@UseGuards(AppThrottlerGuard)` + `@Throttle({ default: { limit, ttl } })`(ttl은 밀리초)를 붙인다. 경로별 수치는 1-1부터.
 * - 모듈 기본 throttler(`default`)에는 수치를 두지 않는다: `@Throttle` 없이 가드만 붙이면 기동 후 첫 요청에서
 *   오류(500)로 드러난다 — 실수로 "제한 없음"이 되는 것을 막는다.
 *   (throttler는 모듈에 등록된 이름에 대해서만 `@Throttle` 값을 읽으므로 `throttlers: []`로는 경로 제한도 동작하지 않는다)
 * - 차단 응답: 429 `RATE_LIMITED`(전역 예외 필터가 평면 본문으로) + 표준 `Retry-After: <초>`.
 *   throttler 기본 헤더(`X-RateLimit-*`, 이름 붙은 throttler의 `Retry-After-<이름>`)는 끈다(`setHeaders: false`).
 */
import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail, type ThrottlerModuleOptions } from '@nestjs/throttler';
import { ErrorCode } from '@academy/shared';
import type { Response } from 'express';

import { AppException } from '../errors/app-exception.js';

/** 모듈 기본 throttler 이름 — 경로의 `@Throttle({ [APP_THROTTLER]: { limit, ttl } })` 키 */
export const APP_THROTTLER = 'default';

export const THROTTLE_NOT_CONFIGURED_MESSAGE =
  'AppThrottlerGuard를 붙인 경로에는 @Throttle({ default: { limit, ttl } })로 수치를 지정해야 합니다';

/** 경로가 수치를 지정하지 않았을 때 호출된다 → 오류 */
function requireRouteValue(): never {
  throw new Error(THROTTLE_NOT_CONFIGURED_MESSAGE);
}

export const APP_THROTTLER_OPTIONS: ThrottlerModuleOptions = {
  throttlers: [{ name: APP_THROTTLER, limit: requireRouteValue, ttl: requireRouteValue }],
  setHeaders: false,
};

/** `Retry-After` 초: 차단 해제까지 남은 시간(올림), 최소 1초 */
export function retryAfterSeconds(detail: Pick<ThrottlerLimitDetail, 'timeToBlockExpire'>): number {
  const seconds = Math.ceil(detail.timeToBlockExpire);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 1;
}

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(context: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Retry-After', String(retryAfterSeconds(detail)));
    throw new AppException(ErrorCode.RATE_LIMITED);
  }
}
