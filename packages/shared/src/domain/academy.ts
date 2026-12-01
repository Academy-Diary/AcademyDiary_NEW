/**
 * 학원·소속 관련 ENUM.
 * 값·순서는 DB ENUM DDL과 같다(docs/dba/changes/2026-12-01-phase1-initial-schema.md 8장).
 * 값은 **끝에만 추가**한다. 삭제·순서 변경 금지. 이 폴더(`domain/`)는 zod를 import하지 않는다.
 */

/** 학원 상태 (`academy.status`) — 운영자 승인 흐름 */
export const AcademyStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type AcademyStatus = (typeof AcademyStatus)[keyof typeof AcademyStatus];

/** 소속 상태 (`academy_member.status`) */
export const MemberStatus = {
  /** 강사 가입 — 원장 승인 대기 */
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  REJECTED: 'REJECTED',
  /** 퇴원·퇴사 */
  LEFT: 'LEFT',
} as const;
export type MemberStatus = (typeof MemberStatus)[keyof typeof MemberStatus];
