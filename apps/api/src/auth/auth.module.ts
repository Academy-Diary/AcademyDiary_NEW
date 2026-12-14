/**
 * 인증 모듈 (01-auth 4장). 가드 3개를 전역(`APP_GUARD`)으로 등록한다 — Nest는 등록 순서대로 실행한다:
 * `AuthGuard`(모든 경로, `@Public()` 제외) → `AcademyGuard`(`@AcademyRoles` 경로만) → `AdminGuard`(`@AdminOnly` 경로만).
 * 뒤의 두 가드는 앞이 만든 인증 컨텍스트를 쓴다. 경로별 `@UseGuards`(예: `AppThrottlerGuard`)는 전역 가드 뒤에 실행된다.
 *
 * 비밀번호 해시·로그인 실패 카운터는 `useFactory`로 등록한다 — 앱(모듈 컨테이너)마다 하나씩 만들어지고 요청마다 새로 만들지 않는다.
 * (`useValue: new …()`로 두면 모듈을 정의할 때 한 번 만들어져 같은 프로세스의 모든 앱이 카운터를 나눠 쓴다)
 * 기동 때 더미 해시를 미리 만든다(`warmUp` — 첫 "없는 아이디" 로그인만 느려져 계정 존재가 드러나지 않게, QA A2 Y-2).
 */
import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { RefreshCookie } from './cookies.js';
import { AcademyGuard } from './guards/academy.guard.js';
import { AdminGuard } from './guards/admin.guard.js';
import { AuthGuard } from './guards/auth.guard.js';
import { PasswordHasher } from './password/password-hasher.js';
import { LoginFailureLimiter, MemoryLoginFailureLimiter } from './rate-limit/login-failure-limiter.js';
import { SessionService } from './session/session.service.js';
import { AccessTokenService } from './tokens/access-token.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AccessTokenService,
    SessionService,
    AuthService,
    RefreshCookie,
    { provide: PasswordHasher, useFactory: () => new PasswordHasher() },
    { provide: LoginFailureLimiter, useFactory: (): LoginFailureLimiter => new MemoryLoginFailureLimiter() },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: AcademyGuard },
    { provide: APP_GUARD, useClass: AdminGuard },
  ],
  exports: [AccessTokenService, SessionService],
})
export class AuthModule implements OnModuleInit {
  constructor(@Inject(PasswordHasher) private readonly hasher: PasswordHasher) {}

  /** 더미 해시 예열. 실패하면 기동이 멈춘다(해시를 만들 수 없으면 로그인도 할 수 없다) */
  async onModuleInit(): Promise<void> {
    await this.hasher.warmUp();
  }
}
