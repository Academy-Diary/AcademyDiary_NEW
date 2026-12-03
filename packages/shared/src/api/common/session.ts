/**
 * 세션 상태·세션 응답 (00-common 7.6, 01-auth 2.4·2.6·3.4) — 프론트의 전체 화면 분기 단일 기준.
 * `GET /api/v1/auth/session` 응답이고, 로그인·학원 전환 응답의 `session`도 같은 스키마다.
 */
import { z } from 'zod';

import { AuthProduct, UserStatus } from '../../domain/account.js';
import { AcademyStatus, MemberStatus } from '../../domain/academy.js';
import { MemberRole, SystemRole } from '../../domain/role.js';
import { IsoDateTimeResponse } from './datetime.js';
import { EntityId } from './entity-id.js';

/**
 * 세션 `state` — 위에서부터 처음 맞는 것(01-auth 2.4 순서 = 00-common 5.3 403 우선순위).
 * `product = WEB`이면 `CONSENT_PENDING` 판정을 건너뛴다(서버 계산 규칙).
 */
export const SessionState = {
  /** 보호자 동의 대기 → L-S5c (MOBILE만) */
  CONSENT_PENDING: 'CONSENT_PENDING',
  /** 활성 학원 없음 → L-S9 (운영자는 운영자 영역) */
  NO_ACADEMY: 'NO_ACADEMY',
  /** 활성 학원의 소속이 `LEFT`·없음·이 제품의 역할이 아님 → L-S6d (2026-12-03 추가) */
  MEMBERSHIP_INACTIVE: 'MEMBERSHIP_INACTIVE',
  /** 학원 정지 → L-S6c */
  ACADEMY_SUSPENDED: 'ACADEMY_SUSPENDED',
  /** 학원 반려 → L-S6a */
  ACADEMY_REJECTED: 'ACADEMY_REJECTED',
  /** 학원 승인 대기 → L-S5a */
  ACADEMY_PENDING: 'ACADEMY_PENDING',
  /** 소속 반려 → L-S6b */
  MEMBERSHIP_REJECTED: 'MEMBERSHIP_REJECTED',
  /** 소속 승인 대기 → L-S5b */
  MEMBERSHIP_PENDING: 'MEMBERSHIP_PENDING',
  /** 사용 가능 → 역할별 첫 화면(`approvalAckRequired`면 먼저 L-S5d) */
  READY: 'READY',
} as const;
export type SessionState = (typeof SessionState)[keyof typeof SessionState];

/** 세션의 사용자 (01-auth 3.4 `user`). 프로필 사진·연락처는 넣지 않는다 */
export const SessionUserSchema = z.object({
  id: EntityId,
  /** 정규화된(소문자) 아이디 */
  loginId: z.string(),
  name: z.string(),
  status: z.enum(UserStatus),
  systemRole: z.enum(SystemRole),
});
export type SessionUser = z.infer<typeof SessionUserSchema>;

/** 소속 한 건의 공통 필드 (`activeAcademy`·`memberships[]`) */
const membershipFields = {
  academyId: EntityId,
  academyName: z.string(),
  academyStatus: z.enum(AcademyStatus),
  memberId: EntityId,
  role: z.enum(MemberRole),
  memberStatus: z.enum(MemberStatus),
};

/**
 * 활성 학원 (01-auth 3.4 `activeAcademy`).
 * 토큰 `aid`에 이 제품 역할의 소속 행이 있으면 그 값(`LEFT`·`REJECTED` 포함), 없으면 응답에서 `null`.
 */
export const ActiveAcademySchema = z.object({
  ...membershipFields,
  /** 원장 + 학원 `REJECTED`일 때만 값. 그 밖 null */
  rejectReason: z.string().nullable(),
  /** 원장만(학원 신청 시각). 그 밖 null */
  appliedAt: IsoDateTimeResponse.nullable(),
  /** 원장만(재신청 시각). 그 밖 null */
  reappliedAt: IsoDateTimeResponse.nullable(),
  /** 학원 `APPROVED` ∧ 원장 ∧ 승인 화면 확인 전 → L-S5d */
  approvalAckRequired: z.boolean(),
});
export type ActiveAcademy = z.infer<typeof ActiveAcademySchema>;

/**
 * 소속 목록 한 건 (01-auth 2.6 "목록 표시": 이 제품 역할 ∧ 소속 `LEFT`·`REJECTED` 아님).
 * 누를 수 있는지는 `selectable`만 본다(서버 계산). 정렬은 화면이 한다.
 */
export const SessionMembershipSchema = z.object({
  ...membershipFields,
  /** true면 학원 전환 API 허용, false면 목록에서 회색·전환 API 409 */
  selectable: z.boolean(),
});
export type SessionMembership = z.infer<typeof SessionMembershipSchema>;

/** 세션 응답 (01-auth 3.4) */
export const SessionResponseSchema = z.object({
  user: SessionUserSchema,
  product: z.enum(AuthProduct),
  state: z.enum(SessionState),
  activeAcademy: ActiveAcademySchema.nullable(),
  /** 목록 표시 소속 전체(페이지 없음). 서버 순서는 보장하지 않는다 */
  memberships: z.array(SessionMembershipSchema),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;
