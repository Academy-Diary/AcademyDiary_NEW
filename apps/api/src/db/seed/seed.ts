/**
 * 시드 실행 본체 — **로컬 개발 전용** (DBA 제안서 10.3). 진입점은 `cli.ts`. 기록: docs/dba/changes/2026-12-03-d2-seed.md
 *
 * - 비밀번호 해시는 A2의 `hashPassword()`(argon2id 운영 파라미터)를 그대로 쓴다 — 시드가 별도 알고리즘을 쓰지 않는다.
 * - 멱등:
 *   · `db:seed`(운영자): 같은 `login_id`의 **운영자**가 있으면 아무것도 바꾸지 않는다(비밀번호도 그대로).
 *     같은 아이디가 일반 계정이거나 운영자 기본 이메일이 다른 계정에 있으면 오류(값은 출력하지 않음) — QA Y-3.
 *   · `db:seed:sample`: 샘플 계정이 **모두** 있으면 건너뛰고, **일부만** 있으면 오류(어중간한 상태 — 수동 정리 후 재실행).
 *     학원·가족은 login_id 같은 자연 키가 없어 "계정 전부 없음"일 때만 한 트랜잭션으로 함께 만든다.
 *     (제안서 10.3 "login_id로 있으면 건너뜀"에서 벗어난 편차 — PM 승인 2026-12-03, 기록 문서 5장)
 * - 트랜잭션: READ COMMITTED + 1213·1020 재시도(`runInTransaction`). 해시는 트랜잭션 밖에서 먼저 계산한다(잠금 시간 단축).
 * - 시각: `SAMPLE_TIMELINE` 순서대로 created_at까지 명시한다(QA Y-2). 운영자 계정의 created_at은 실제 실행 시각.
 */
import { eq, inArray } from 'drizzle-orm';

import { AcademyStatus, MemberRole, MemberStatus, SystemRole, UserStatus } from '@academy/shared';

import { hashPassword } from '../../auth/password/password-hasher.js';
import type { Database, Transaction } from '../database.js';
import { academy, academyMember, family, user } from '../schema/index.js';
import { runInTransaction } from '../transaction.js';
import {
  ADMIN_DEFAULTS,
  SAMPLE_ACADEMIES,
  SAMPLE_FAMILIES,
  SAMPLE_TIMELINE,
  SAMPLE_USERS,
  type SampleAcademyKey,
  type SampleFamilyKey,
  type SampleMembership,
  type SampleUser,
} from './sample-data.js';

export type SeedResult = { created: true; count: number } | { created: false; reason: string };

const DAY_MS = 86_400_000;
/** DATETIME은 초 단위로 저장되므로 밀리초를 버려 비교·표시를 단순하게 한다 */
export const daysAgo = (now: Date, days: number) => new Date(Math.floor((now.getTime() - days * DAY_MS) / 1000) * 1000);

export interface SeedAdminInput {
  /** 정규화된(소문자) 아이디 */
  loginId: string;
  password: string;
}

/** 운영자 1명. 같은 아이디의 운영자가 있으면 그대로 둔다 */
export async function seedAdmin(db: Database, input: SeedAdminInput): Promise<SeedResult> {
  const passwordHash = await hashPassword(input.password);
  return runInTransaction(db, async (tx) => {
    const [existing] = await tx
      .select({ systemRole: user.systemRole })
      .from(user)
      .where(eq(user.loginId, input.loginId));
    if (existing) {
      if (existing.systemRole !== SystemRole.ADMIN) {
        throw new Error(
          `아이디(${input.loginId})가 운영자가 아닌 계정으로 이미 있습니다. SEED_ADMIN_LOGIN_ID를 다른 값으로 바꾸세요`,
        );
      }
      return { created: false, reason: `운영자 계정(${input.loginId})이 이미 있어 건너뜀` };
    }
    const [emailTaken] = await tx.select({ id: user.id }).from(user).where(eq(user.email, ADMIN_DEFAULTS.email));
    if (emailTaken) {
      throw new Error(
        '운영자 기본 이메일이 이미 다른 계정에 있습니다(아이디를 바꿔 다시 실행한 경우). 기존 운영자 아이디로 SEED_ADMIN_LOGIN_ID를 맞추세요',
      );
    }
    await tx.insert(user).values({
      loginId: input.loginId,
      passwordHash,
      name: ADMIN_DEFAULTS.name,
      email: ADMIN_DEFAULTS.email,
      status: UserStatus.ACTIVE,
      systemRole: SystemRole.ADMIN,
    });
    return { created: true, count: 1 };
  });
}

export interface SeedSampleInput {
  /** 승인·반려·정지 학원의 처리자(운영자) 아이디 — `db:seed`를 먼저 실행해 둔다 */
  adminLoginId: string;
  password: string;
  now?: Date;
}

/** 샘플 학원 5·가족 2·계정 15 (sample-data.ts). 전부 없을 때만 한 트랜잭션으로 만든다 */
export async function seedSample(db: Database, input: SeedSampleInput): Promise<SeedResult> {
  const now = input.now ?? new Date();
  // 같은 비밀번호라도 계정마다 salt가 달라야 하므로 계정 수만큼 해시한다
  const hashes = await Promise.all(SAMPLE_USERS.map(() => hashPassword(input.password)));
  const loginIds = SAMPLE_USERS.map((u) => u.loginId);

  return runInTransaction(db, async (tx) => {
    const [admin] = await tx
      .select({ id: user.id, systemRole: user.systemRole })
      .from(user)
      .where(eq(user.loginId, input.adminLoginId));
    if (!admin || admin.systemRole !== SystemRole.ADMIN) {
      throw new Error(`운영자 계정(${input.adminLoginId})이 없습니다. db:seed를 먼저 실행하세요`);
    }
    const existing = await tx.select({ loginId: user.loginId }).from(user).where(inArray(user.loginId, loginIds));
    if (existing.length === loginIds.length) {
      return { created: false, reason: '샘플 계정이 이미 모두 있어 건너뜀' };
    }
    if (existing.length > 0) {
      const names = existing
        .map((e) => e.loginId)
        .sort()
        .join(', ');
      throw new Error(`샘플 계정 일부만 있습니다(${names}). 어중간한 상태라 중단합니다 — 수동 정리 후 다시 실행하세요`);
    }

    const academyIds = await insertAcademies(tx, admin.id, now);
    const familyIds = await insertFamilies(tx, academyIds, now);
    for (const [index, sample] of SAMPLE_USERS.entries()) {
      const [created] = await tx
        .insert(user)
        .values({
          loginId: sample.loginId,
          passwordHash: hashes[index]!,
          name: sample.name,
          birthDate: sample.birthDate ?? null,
          phone: sample.phone ?? null,
          email: sample.email ?? null,
          status: sample.status,
          systemRole: SystemRole.USER,
          createdAt: userCreatedAt(sample, now),
        })
        .$returningId();
      for (const membership of sample.memberships) {
        await tx.insert(academyMember).values(memberRow(membership, created!.id, academyIds, familyIds, now));
      }
    }
    return { created: true, count: SAMPLE_USERS.length };
  });
}

async function insertAcademies(tx: Transaction, adminId: number, now: Date): Promise<Map<SampleAcademyKey, number>> {
  const ids = new Map<SampleAcademyKey, number>();
  for (const sample of SAMPLE_ACADEMIES) {
    // ck_academy_review_state: PENDING이 아니면 처리자·처리 시각 필수
    const reviewed = sample.status !== AcademyStatus.PENDING;
    const [created] = await tx
      .insert(academy)
      .values({
        name: sample.name,
        status: sample.status,
        reviewedByUserId: reviewed ? adminId : null,
        reviewedAt: reviewed ? daysAgo(now, SAMPLE_TIMELINE.academyReviewed) : null,
        rejectReason: sample.rejectReason ?? null,
        createdAt: daysAgo(now, SAMPLE_TIMELINE.academyCreated),
      })
      .$returningId();
    ids.set(sample.key, created!.id);
  }
  return ids;
}

async function insertFamilies(
  tx: Transaction,
  academyIds: Map<SampleAcademyKey, number>,
  now: Date,
): Promise<Map<SampleFamilyKey, number>> {
  const ids = new Map<SampleFamilyKey, number>();
  for (const sample of SAMPLE_FAMILIES) {
    const issuedAt = daysAgo(now, SAMPLE_TIMELINE.familyCodeIssued);
    const [created] = await tx
      .insert(family)
      .values({
        academyId: academyIds.get(sample.academy)!,
        code: sample.code,
        label: sample.label,
        codeIssuedAt: issuedAt,
        createdAt: issuedAt,
      })
      .$returningId();
    ids.set(sample.key, created!.id);
  }
  return ids;
}

/** `user.created_at` = 가장 이른 소속 신청 시각 — 단위 테스트용 export */
export function userCreatedAt(sample: SampleUser, now: Date): Date {
  return daysAgo(now, Math.max(...sample.memberships.map((m) => m.appliedDaysAgo)));
}

/** 소속 행 (ck_academy_member_status_dates: ACTIVE·LEFT ↔ joined_at, LEFT ↔ left_at) — 단위 테스트용 export */
export function memberRow(
  membership: SampleMembership,
  userId: number,
  academyIds: ReadonlyMap<SampleAcademyKey, number>,
  familyIds: ReadonlyMap<SampleFamilyKey, number>,
  now: Date,
): typeof academyMember.$inferInsert {
  const joined = membership.status === MemberStatus.ACTIVE || membership.status === MemberStatus.LEFT;
  const left = membership.status === MemberStatus.LEFT;
  const academyId = academyIds.get(membership.academy);
  const familyId = membership.family === undefined ? null : familyIds.get(membership.family);
  if (academyId === undefined || familyId === undefined) {
    throw new Error('샘플 데이터의 학원·가족 키가 맞지 않습니다');
  }
  if (joined !== (membership.joinedDaysAgo !== undefined) || left !== (membership.leftDaysAgo !== undefined)) {
    throw new Error('샘플 데이터의 소속 상태와 합류·퇴사 시각이 맞지 않습니다');
  }
  return {
    academyId,
    userId,
    role: membership.role,
    status: membership.status,
    familyId,
    joinedAt: membership.joinedDaysAgo === undefined ? null : daysAgo(now, membership.joinedDaysAgo),
    leftAt: membership.leftDaysAgo === undefined ? null : daysAgo(now, membership.leftDaysAgo),
    academyApprovalAckedAt:
      membership.role === MemberRole.CHIEF && membership.approvalAcked
        ? daysAgo(now, SAMPLE_TIMELINE.chiefApprovalAcked)
        : null,
    createdAt: daysAgo(now, membership.appliedDaysAgo),
  };
}
