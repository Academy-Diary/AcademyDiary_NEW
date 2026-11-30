/** 학원 소속 역할 (`academy_member.role`). 같은 학원 안에서 한 사람은 역할 하나만 가진다. */
export const MemberRole = {
  CHIEF: 'CHIEF',
  TEACHER: 'TEACHER',
  PARENT: 'PARENT',
  STUDENT: 'STUDENT',
} as const;
export type MemberRole = (typeof MemberRole)[keyof typeof MemberRole];

/** 서비스 전역 권한 (`user.system_role`). ADMIN = 서비스 운영자. */
export const SystemRole = {
  USER: 'USER',
  ADMIN: 'ADMIN',
} as const;
export type SystemRole = (typeof SystemRole)[keyof typeof SystemRole];

/** 웹(원장·강사·운영자)과 모바일(학부모·학생) 중 어디서 사용하는 역할인지 */
export const WEB_ROLES: readonly MemberRole[] = [MemberRole.CHIEF, MemberRole.TEACHER];
export const MOBILE_ROLES: readonly MemberRole[] = [MemberRole.PARENT, MemberRole.STUDENT];
