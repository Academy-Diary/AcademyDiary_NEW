import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth:public';

/**
 * 인증 없이 부르는 경로 (01-auth 4.1). 전역 `AuthGuard`가 건너뛴다 — 이 표시가 없는 경로는 모두 Bearer access가 필요하다.
 * 메서드 또는 컨트롤러 클래스에 붙인다.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
