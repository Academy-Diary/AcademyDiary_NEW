/**
 * `AdminGuard` — 전역 등록, `@AdminOnly()`가 있는 경로에서만 동작 (01-auth 4.3, 00-common 8장).
 * `systemRole`은 `AuthGuard`가 이번 요청에서 DB(`user.system_role`)로 읽은 값이다(토큰에는 없다) → 권한 회수가 다음 요청부터 반영된다.
 */
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, SystemRole } from '@academy/shared';

import { AppException } from '../../common/errors/app-exception.js';
import { getAuthContext } from '../auth-context.js';
import { ADMIN_ONLY_KEY } from '../decorators/admin-only.js';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.reflector.getAllAndOverride<boolean | undefined>(ADMIN_ONLY_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const auth = getAuthContext(context.switchToHttp().getRequest<object>());
    if (auth === undefined) throw new Error('AdminGuard: 인증 컨텍스트가 없습니다 (@Public 경로에 @AdminOnly를 붙일 수 없음)');
    if (auth.systemRole !== SystemRole.ADMIN) throw new AppException(ErrorCode.FORBIDDEN);
    return true;
  }
}
