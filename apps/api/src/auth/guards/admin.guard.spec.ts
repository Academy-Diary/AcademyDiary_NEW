import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthProduct, ErrorCode, SystemRole, UserStatus } from '@academy/shared';

import { AppException } from '../../common/errors/app-exception.js';
import { type AuthContext, setAuthContext } from '../auth-context.js';
import { AdminOnly } from '../decorators/admin-only.js';
import { AdminGuard } from './admin.guard.js';

const guard = new AdminGuard(new Reflector());

class Routes {
  @AdminOnly()
  admin() {}
  open() {}
}
/** 클래스 단위 — 메서드에 없어도 클래스 값을 읽는다(`getAllAndOverride`) */
@AdminOnly()
class AdminClass {
  any() {}
}

function contextOf(route: string, systemRole?: SystemRole, cls: new () => object = Routes): ExecutionContext {
  const request = {};
  if (systemRole) {
    const auth: AuthContext = { userId: 1, sessionId: 2, tokenAcademyId: null, product: AuthProduct.WEB, userStatus: UserStatus.ACTIVE, systemRole };
    setAuthContext(request, auth);
  }
  return {
    getHandler: () => (cls.prototype as Record<string, unknown>)[route],
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AdminGuard', () => {
  it('@AdminOnly 없음·ADMIN → 통과, USER → 403 FORBIDDEN, 인증 컨텍스트 없음(@Public + @AdminOnly) → 설정 오류', () => {
    expect(guard.canActivate(contextOf('open'))).toBe(true);
    expect(guard.canActivate(contextOf('admin', SystemRole.ADMIN))).toBe(true);
    expect(() => guard.canActivate(contextOf('admin', SystemRole.USER))).toThrow(
      expect.objectContaining({ constructor: AppException, code: ErrorCode.FORBIDDEN }),
    );
    expect(() => guard.canActivate(contextOf('admin'))).toThrow(/@Public/);
  });

  it('클래스 단위 @AdminOnly도 적용: USER → 403 FORBIDDEN, ADMIN 통과', () => {
    expect(() => guard.canActivate(contextOf('any', SystemRole.USER, AdminClass))).toThrow(
      expect.objectContaining({ code: ErrorCode.FORBIDDEN }),
    );
    expect(guard.canActivate(contextOf('any', SystemRole.ADMIN, AdminClass))).toBe(true);
  });
});
