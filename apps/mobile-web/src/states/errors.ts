import type { MemberRole } from '@academy/shared';

/** 탭 경로 권한 검사 실패 → 콘텐츠 영역 L-S4 (리다이렉트하지 않음 — 00-layout 4장) */
export class ForbiddenRouteError extends Error {
  override readonly name = 'ForbiddenRouteError';
  /** 이 탭을 쓸 수 있는 역할 (L-S4 "{역할}만 이용할 수 있는 메뉴예요") */
  readonly allowed: readonly MemberRole[];

  constructor(allowed: readonly MemberRole[]) {
    super('forbidden');
    this.allowed = allowed;
  }
}

export function isForbiddenRouteError(error: unknown): error is ForbiddenRouteError {
  return error instanceof ForbiddenRouteError;
}
