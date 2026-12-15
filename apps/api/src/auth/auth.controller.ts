/**
 * 인증 경로 (01-auth 3장, `/api/v1/auth`). 처리 흐름은 `AuthService`, 여기서는 HTTP(쿠키·헤더·상태 코드)만 다룬다.
 * 본문 있는 응답은 모두 `@SerializeOptions({ schema })`로 shared 스키마를 통과시킨다(00-common 11.5 — 스키마에 없는 값이 나가지 않게).
 * 로그아웃은 204(본문 없음)라 스키마가 없다(라우트 메타데이터 검사가 204를 자동 제외 — B5 Q3).
 */
import {
  Body,
  Controller,
  Cookies,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Ip,
  Post,
  Res,
  SerializeOptions,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type LoginRequest,
  LoginRequestSchema,
  type LoginResponse,
  LoginResponseSchema,
  type LogoutRequest,
  LogoutRequestSchema,
  type SessionResponse,
  SessionResponseSchema,
} from '@academy/shared';
import type { Response } from 'express';
import type { z } from 'zod';

import { APP_THROTTLER, AppThrottlerGuard } from '../common/throttling/app-throttler.js';
import type { AuthContext } from './auth-context.js';
import { AuthService, LoginRateLimitedException } from './auth.service.js';
import { REFRESH_COOKIE_NAME, RefreshCookie } from './cookies.js';
import { CurrentAuth } from './decorators/current-auth.js';
import { Public } from './decorators/public.js';

/** 로그인 요청 수 제한: IP 1분 60회(모든 요청 — 01-auth 6.1). 실패 횟수는 서비스의 실패 카운터 */
export const LOGIN_THROTTLE = { limit: 60, ttl: 60_000 } as const;

/**
 * `Set-Cookie`를 붙이기 **전에** 응답 스키마를 확인한다(01-auth 3.1 ☑️Q4, QA A6a Y-2).
 * `@SerializeOptions` 검증은 핸들러가 끝난 뒤 인터셉터에서 돌기 때문에, 거기서 실패하면 이미 붙인 refresh 쿠키가 500과 함께 나간다.
 * 실패 오류는 Nest `StandardSchemaSerializerInterceptor`와 같은 형식(`Serialization failed: <스키마 문구>`) → 전역 필터 500 `INTERNAL_ERROR`,
 * 로그 요약도 같다(스키마 문구만, 입력값 없음). 전역 필터는 건드리지 않는다(로그아웃의 쿠키 삭제와 충돌하지 않게). 재발급(A7)도 같은 규칙.
 */
export async function assertResponseSchema(schema: z.ZodType, value: unknown): Promise<void> {
  const result = await schema.safeParseAsync(value);
  if (!result.success) throw new Error(`Serialization failed: ${result.error.issues.map((issue) => issue.message).join(', ')}`);
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(RefreshCookie) private readonly refreshCookie: RefreshCookie,
  ) {}

  /** 3.1 로그인 — ① throttler(가드) → ② 검증 파이프 → ③~⑩ 서비스 */
  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @UseGuards(AppThrottlerGuard)
  @Throttle({ [APP_THROTTLER]: LOGIN_THROTTLE })
  @SerializeOptions({ schema: LoginResponseSchema })
  async login(
    @Body({ schema: LoginRequestSchema }) body: LoginRequest,
    @Ip() ip: string | undefined,
    @Cookies(REFRESH_COOKIE_NAME) refreshCookie: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponse> {
    try {
      const outcome = await this.auth.login(body, { ip, refreshCookie });
      if (outcome.cookie !== null) {
        // 응답 스키마를 통과한 뒤에만 쿠키 — 실패한 500에는 Set-Cookie가 없다
        await assertResponseSchema(LoginResponseSchema, outcome.response);
        this.refreshCookie.set(response, outcome.cookie.token, outcome.cookie.maxAgeSeconds);
      }
      return outcome.response;
    } catch (error) {
      // 실패 카운터 차단: throttler 429와 같은 형식(본문 RATE_LIMITED + 표준 Retry-After 초)
      if (error instanceof LoginRateLimitedException) response.setHeader('Retry-After', String(error.retryAfterSeconds));
      throw error;
    }
  }

  /** 3.4 세션 조회 — `AuthGuard`만(학원 가드 없음: 학원 상태와 무관하게 200, QA A5 S-1). 토큰의 `aid` 기준. 요청 제한 없음(6.1) */
  @Get('session')
  @SerializeOptions({ schema: SessionResponseSchema })
  session(@CurrentAuth() auth: AuthContext): Promise<SessionResponse> {
    return this.auth.session(auth);
  }

  /**
   * 3.5 로그아웃 — `@Public()`(access가 만료돼도 로그아웃할 수 있게), 204. 요청 제한 없음(6.1).
   * 쿠키는 **항상** 지운다: 서비스보다 먼저 붙여, 세션을 못 찾았거나 폐기 중 오류(5xx)가 나도 이 브라우저에 refresh가 남지 않게 한다
   * (오류 응답에도 이미 붙인 헤더가 남는다 — 전역 필터는 Set-Cookie를 건드리지 않는다, A6a Y-2 결정).
   * 검증 파이프(400)·CSRF 검사(403)는 핸들러 전에 끝나 쿠키를 지우지 않는다 — 다른 출처 페이지가 로그아웃시키지 못한다.
   */
  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body({ schema: LogoutRequestSchema }) body: LogoutRequest,
    @Cookies(REFRESH_COOKIE_NAME) refreshCookie: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    this.refreshCookie.clear(response);
    await this.auth.logout({ bodyRefreshToken: body.refreshToken, refreshCookie, authorization });
  }
}
