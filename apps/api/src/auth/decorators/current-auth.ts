import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import { getAuthContext } from '../auth-context.js';

/**
 * 가드가 만든 인증 컨텍스트 (00-common 8장). `@AcademyRoles` 경로면 `AcademyAuthContext`(memberId·role 포함), 그 밖은 `AuthContext`.
 * `@Public()` 경로에서 쓰면 컨텍스트가 없어 오류(500) — 잘못 붙인 것을 바로 드러낸다.
 */
export const CurrentAuth = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const auth = getAuthContext(context.switchToHttp().getRequest<object>());
  if (auth === undefined) throw new Error('@CurrentAuth(): 인증 컨텍스트가 없습니다 (@Public 경로에서는 쓸 수 없음)');
  return auth;
});
