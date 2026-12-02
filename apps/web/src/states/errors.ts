import type { MemberRole, SystemRole } from '@academy/shared';

type AllowedRole = MemberRole | typeof SystemRole.ADMIN;

/** 경로 권한 검사 실패 → 콘텐츠 영역 L-S4 (리다이렉트하지 않음 — 00-layout 2.2) */
export class ForbiddenRouteError extends Error {
  override readonly name = 'ForbiddenRouteError';
  /** 이 메뉴를 쓸 수 있는 역할 (L-S4 "{역할}만 이용할 수 있는 메뉴예요") */
  readonly allowed: readonly AllowedRole[];
  /** 보고 있는 사람의 역할 (원장이면 두 번째 문장 생략) */
  readonly viewerRole: MemberRole | null;

  constructor(allowed: readonly AllowedRole[], viewerRole: MemberRole | null) {
    super('forbidden');
    this.allowed = allowed;
    this.viewerRole = viewerRole;
  }
}

export function isForbiddenRouteError(error: unknown): error is ForbiddenRouteError {
  return error instanceof ForbiddenRouteError;
}
