/**
 * 가드 e2e용 테스트 전용 컨트롤러 (01-auth 4.4 — 1-1에는 학원 가드를 쓰는 운영 경로가 없다). 운영 AppModule에는 넣지 않는다.
 * 모든 경로는 `@Public()` 없이 가드가 만든 인증 컨텍스트를 그대로 돌려준다.
 */
import { Controller, Get } from '@nestjs/common';
import { MemberRole, SessionState } from '@academy/shared';

import type { AcademyAuthContext, AuthContext } from '../../src/auth/auth-context.js';
import { AcademyRoles } from '../../src/auth/decorators/academy-roles.js';
import { AdminOnly } from '../../src/auth/decorators/admin-only.js';
import { AllowAcademyStates } from '../../src/auth/decorators/allow-academy-states.js';
import { CurrentAuth } from '../../src/auth/decorators/current-auth.js';

@Controller('__test/auth')
export class GuardTestController {
  @Get('me') // AuthGuard만
  me(@CurrentAuth() auth: AuthContext) {
    return auth;
  }

  @Get('teacher')
  @AcademyRoles(MemberRole.TEACHER)
  teacher(@CurrentAuth() auth: AcademyAuthContext) {
    return auth;
  }

  @Get('chief')
  @AcademyRoles(MemberRole.CHIEF)
  chief(@CurrentAuth() auth: AcademyAuthContext) {
    return auth;
  }

  @Get('family')
  @AcademyRoles(MemberRole.PARENT, MemberRole.STUDENT)
  family(@CurrentAuth() auth: AcademyAuthContext) {
    return auth;
  }

  /** 상태 화면에서 부르는 원장 API 모양 (1-3 재신청 등) */
  @Get('chief-status')
  @AcademyRoles(MemberRole.CHIEF)
  @AllowAcademyStates(SessionState.ACADEMY_PENDING, SessionState.ACADEMY_REJECTED)
  chiefStatus(@CurrentAuth() auth: AcademyAuthContext) {
    return auth;
  }

  @Get('admin')
  @AdminOnly()
  admin(@CurrentAuth() auth: AuthContext) {
    return auth;
  }
}
