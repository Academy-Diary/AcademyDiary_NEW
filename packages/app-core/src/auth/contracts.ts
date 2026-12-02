/**
 * 인증 응답 스키마 — **임시** (00-common 7.3·7.6 승인 문서의 예시 그대로).
 *
 * `@academy/shared`에는 아직 `SessionResponse`·재발급 응답 스키마가 없다(세부 필드는 1-1 `01-auth.md`에서 확정).
 * 0-5 골격은 세션 응답을 방어 파싱(`safeParse` 실패 → L-S3a)해야 하므로, 7.6 예시 필드만 여기에 둔다.
 * backend가 shared에 스키마를 추가하면 이 파일을 지우고 shared 것을 쓴다(frontend memory 미해결 질문).
 * 명세에 없는 필드는 넣지 않는다. 서버가 더 보낸 필드는 Zod 기본 동작(strip)으로 버린다.
 */
import {
  AcademyStatus,
  AuthProduct,
  IsoDateTimeResponse,
  MemberRole,
  MemberStatus,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';
import { z } from 'zod';

const Id = z.number().int().positive();

export const SessionUserSchema = z.object({
  id: Id,
  loginId: z.string(),
  name: z.string(),
  status: z.enum(UserStatus),
  systemRole: z.enum(SystemRole),
});

/** 세션 응답의 소속 한 건 (7.6 `memberships[]`) */
export const SessionMembershipSchema = z.object({
  academyId: Id,
  academyName: z.string(),
  academyStatus: z.enum(AcademyStatus),
  memberId: Id,
  role: z.enum(MemberRole),
  memberStatus: z.enum(MemberStatus),
});

/** 활성 학원 (7.6 `activeAcademy`) — 활성 학원이 없으면(`NO_ACADEMY`) null */
export const ActiveAcademySchema = SessionMembershipSchema.extend({
  rejectReason: z.string().nullable(),
  appliedAt: IsoDateTimeResponse.nullable(),
  reappliedAt: IsoDateTimeResponse.nullable(),
  approvalAckRequired: z.boolean(),
});

export const SessionSchema = z.object({
  user: SessionUserSchema,
  product: z.enum(AuthProduct),
  state: z.enum(SessionState),
  activeAcademy: ActiveAcademySchema.nullable(),
  memberships: z.array(SessionMembershipSchema),
});

export type SessionUser = z.infer<typeof SessionUserSchema>;
export type SessionMembership = z.infer<typeof SessionMembershipSchema>;
export type ActiveAcademy = z.infer<typeof ActiveAcademySchema>;
export type Session = z.infer<typeof SessionSchema>;

/**
 * 재발급 응답 (7.3) — `{ accessToken, accessTokenExpiresAt, refreshToken?, refreshTokenExpiresAt? }`.
 * refresh 필드는 BODY 방식일 때만 있다(COOKIE면 키 자체가 없음 — 7.3, 1-1에서 null 통일 가능성 있음 → nullish 허용).
 */
export const RefreshResponseSchema = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: IsoDateTimeResponse,
  refreshToken: z.string().min(1).nullish(),
  refreshTokenExpiresAt: IsoDateTimeResponse.nullish(),
});
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;
