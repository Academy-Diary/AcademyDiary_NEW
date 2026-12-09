/**
 * 인증 모듈 (01-auth 4장). 가드 3개를 전역(`APP_GUARD`)으로 등록한다 — Nest는 등록 순서대로 실행한다:
 * `AuthGuard`(모든 경로, `@Public()` 제외) → `AcademyGuard`(`@AcademyRoles` 경로만) → `AdminGuard`(`@AdminOnly` 경로만).
 * 뒤의 두 가드는 앞이 만든 인증 컨텍스트를 쓴다. 경로별 `@UseGuards`(예: `AppThrottlerGuard`)는 전역 가드 뒤에 실행된다.
 */
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AcademyGuard } from './guards/academy.guard.js';
import { AdminGuard } from './guards/admin.guard.js';
import { AuthGuard } from './guards/auth.guard.js';
import { SessionService } from './session/session.service.js';
import { AccessTokenService } from './tokens/access-token.service.js';

@Module({
  providers: [
    AccessTokenService,
    SessionService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: AcademyGuard },
    { provide: APP_GUARD, useClass: AdminGuard },
  ],
  exports: [AccessTokenService, SessionService],
})
export class AuthModule {}
