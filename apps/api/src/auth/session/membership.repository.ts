/**
 * 세션 계산용 조회 — 소속 + 학원을 한 쿼리로 읽는다(01-auth 9장 인덱스, `db.query` 금지).
 *
 * - 사용자의 소속 전체: `fk_academy_member_user_id` 인덱스 + `academy` PK (세션 응답 `memberships`·기본 학원 2.5)
 * - 학원 하나의 소속: `uq_academy_member_academy_id_user_id` + `academy` PK (학원 가드·전환 — A5·A7)
 * - 세션 사용자: `user` PK
 * 트랜잭션 안에서도 부를 수 있게 첫 인자로 `DbOrTx`를 받는다.
 */
import { and, eq } from 'drizzle-orm';

import type { DbOrTx } from '../../db/database.js';
import { academy, academyMember, user } from '../../db/schema/index.js';
import type { LastAcademyIds, MembershipRecord } from './session-state.js';

const membershipColumns = {
  memberId: academyMember.id,
  academyId: academyMember.academyId,
  academyName: academy.name,
  academyStatus: academy.status,
  role: academyMember.role,
  memberStatus: academyMember.status,
  joinedAt: academyMember.joinedAt,
  createdAt: academyMember.createdAt,
  academyApprovalAckedAt: academyMember.academyApprovalAckedAt,
  academyRejectReason: academy.rejectReason,
  academyCreatedAt: academy.createdAt,
  academyReappliedAt: academy.reappliedAt,
};

/** 세션 응답 `user` + 기본 학원 선택에 필요한 사용자 값 */
export interface SessionUserRecord extends LastAcademyIds {
  id: number;
  loginId: string;
  name: string;
  status: (typeof user.$inferSelect)['status'];
  systemRole: (typeof user.$inferSelect)['systemRole'];
}

/** 사용자의 소속 전체(모든 역할·상태). 제품별 거르기는 `session-state.ts`가 한다 */
export async function findMembershipsByUser(db: DbOrTx, userId: number): Promise<MembershipRecord[]> {
  return db
    .select(membershipColumns)
    .from(academyMember)
    .innerJoin(academy, eq(academy.id, academyMember.academyId))
    .where(eq(academyMember.userId, userId));
}

/** 학원 하나의 소속(역할 무관). 없으면 null */
export async function findMembershipByAcademy(
  db: DbOrTx,
  userId: number,
  academyId: number,
): Promise<MembershipRecord | null> {
  const rows = await db
    .select(membershipColumns)
    .from(academyMember)
    .innerJoin(academy, eq(academy.id, academyMember.academyId))
    .where(and(eq(academyMember.academyId, academyId), eq(academyMember.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

/** 세션 사용자. 없으면 null (비밀번호 해시는 읽지 않는다) */
export async function findSessionUser(db: DbOrTx, userId: number): Promise<SessionUserRecord | null> {
  const rows = await db
    .select({
      id: user.id,
      loginId: user.loginId,
      name: user.name,
      status: user.status,
      systemRole: user.systemRole,
      lastWebAcademyId: user.lastWebAcademyId,
      lastMobileAcademyId: user.lastMobileAcademyId,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return rows[0] ?? null;
}
