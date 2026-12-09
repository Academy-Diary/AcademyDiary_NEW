import { SetMetadata } from '@nestjs/common';
import type { MemberRole } from '@academy/shared';

export const ACADEMY_ROLES_KEY = 'auth:academy-roles';

/**
 * 학원 범위 경로 (01-auth 4.2). `AcademyGuard`가 토큰 `aid`의 소속·학원 상태(2.4)를 확인한 뒤 역할을 본다.
 * 원장 ⊃ 강사: `@AcademyRoles(TEACHER)`는 `CHIEF`도 통과한다(`ROLE_INCLUDES`). 역할은 하나 이상 반드시 적는다.
 */
export const AcademyRoles = (role: MemberRole, ...roles: MemberRole[]) => SetMetadata(ACADEMY_ROLES_KEY, [role, ...roles]);
