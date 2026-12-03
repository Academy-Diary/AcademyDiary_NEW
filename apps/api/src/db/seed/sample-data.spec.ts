/**
 * 샘플 데이터가 스키마 CHECK·업무 규칙을 지키는지 DB 없이 확인한다 (DB 반영은 PM 지시 후 academy_dev에서 실측).
 */
import {
  AcademyStatus,
  loginIdSchema,
  MemberRole,
  MemberStatus,
  MOBILE_ROLES,
  SessionState,
  UserStatus,
  WEB_ROLES,
} from '@academy/shared';

import {
  SAMPLE_ACADEMIES,
  SAMPLE_FAMILIES,
  SAMPLE_MANUAL_STATES,
  SAMPLE_TIMELINE,
  SAMPLE_USERS,
  type SampleAcademyKey,
  type SampleFamilyKey,
} from './sample-data.js';
import { daysAgo, memberRow, userCreatedAt } from './seed.js';

const NOW = new Date('2026-12-03T00:00:00.000Z');

describe('샘플 데이터 — 스키마 규칙', () => {
  it('login_id는 shared 형식을 통과하고 정규화 결과와 같으며 중복이 없다', () => {
    const ids = SAMPLE_USERS.map((u) => u.loginId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(loginIdSchema.parse(id)).toBe(id);
    }
  });

  it('이메일은 소문자·중복 없음, 학생은 이메일 없이 생년월일 필수, 그 외는 이메일 필수', () => {
    const emails = SAMPLE_USERS.flatMap((u) => (u.email ? [u.email] : []));
    expect(new Set(emails).size).toBe(emails.length);
    for (const u of SAMPLE_USERS) {
      if (u.email) expect(u.email).toBe(u.email.toLowerCase());
      if (u.phone) expect(u.phone).toMatch(/^[0-9]{9,11}$/);
      const isStudent = u.memberships.some((m) => m.role === MemberRole.STUDENT);
      expect(isStudent ? u.birthDate : u.email, u.loginId).toBeDefined();
      if (isStudent) expect(u.email, u.loginId).toBeUndefined();
      else expect(u.birthDate, u.loginId).toBeUndefined();
    }
  });

  it('가족 코드는 대문자·12자 이하·중복 없음', () => {
    for (const f of SAMPLE_FAMILIES) {
      expect(f.code).toBe(f.code.toUpperCase());
      expect(f.code.length).toBeLessThanOrEqual(12);
    }
    expect(new Set(SAMPLE_FAMILIES.map((f) => f.code)).size).toBe(SAMPLE_FAMILIES.length);
  });

  it('반려 사유는 REJECTED 학원에만', () => {
    for (const a of SAMPLE_ACADEMIES) {
      expect(a.rejectReason !== undefined, a.key).toBe(a.status === AcademyStatus.REJECTED);
    }
  });

  it('한 사람은 한 학원에 소속 하나, 가족은 같은 학원·학부모·학생만, 학부모는 가족당 2명 이하', () => {
    const familyAcademy = new Map(SAMPLE_FAMILIES.map((f) => [f.key, f.academy]));
    const parents = new Map<string, number>();
    for (const u of SAMPLE_USERS) {
      const academies = u.memberships.map((m) => m.academy);
      expect(new Set(academies).size, u.loginId).toBe(academies.length);
      for (const m of u.memberships) {
        const familyRole = m.role === MemberRole.PARENT || m.role === MemberRole.STUDENT;
        expect(m.family !== undefined, u.loginId).toBe(familyRole);
        if (m.family) expect(familyAcademy.get(m.family), u.loginId).toBe(m.academy);
        if (m.role === MemberRole.PARENT) parents.set(m.family!, (parents.get(m.family!) ?? 0) + 1);
        expect(m.approvalAcked === undefined || m.role === MemberRole.CHIEF, u.loginId).toBe(true);
      }
    }
    for (const count of parents.values()) expect(count).toBeLessThanOrEqual(2);
  });

  it('PENDING_CONSENT는 학생만', () => {
    for (const u of SAMPLE_USERS.filter((x) => x.status === UserStatus.PENDING_CONSENT)) {
      expect(
        u.memberships.every((m) => m.role === MemberRole.STUDENT),
        u.loginId,
      ).toBe(true);
    }
  });
});

describe('샘플 데이터 — 상태별 계정 범위 (01-auth 2.4)', () => {
  it('세션 state 9개를 모두 다룬다 (로그인 기대값 + 수동 절차)', () => {
    const covered = new Set<string>([
      ...SAMPLE_USERS.flatMap((u) => Object.values(u.expected)),
      ...SAMPLE_MANUAL_STATES,
    ]);
    // 운영자(db:seed)는 소속이 없어 NO_ACADEMY — 샘플에도 NO_ACADEMY 계정이 있다
    expect([...covered].sort()).toEqual(Object.values(SessionState).sort());
  });

  it('기대 state의 제품은 역할과 맞다 (READY·상태 화면은 그 제품의 역할 소속이 있어야 함)', () => {
    for (const u of SAMPLE_USERS) {
      for (const [product, state] of Object.entries(u.expected)) {
        const roles = product === 'WEB' ? WEB_ROLES : MOBILE_ROLES;
        const hasRole = u.memberships.some((m) => roles.includes(m.role) && m.status !== MemberStatus.LEFT);
        if (state === 'NO_ACADEMY') expect(hasRole, `${u.loginId} ${product}`).toBe(false);
        else expect(hasRole || state === 'CONSENT_PENDING', `${u.loginId} ${product}`).toBe(true);
      }
    }
  });
});

describe('memberRow — ck_academy_member_* 규칙', () => {
  const academyIds = new Map<SampleAcademyKey, number>(SAMPLE_ACADEMIES.map((a, i) => [a.key, i + 1]));
  const familyIds = new Map<SampleFamilyKey, number>(SAMPLE_FAMILIES.map((f, i) => [f.key, i + 10]));
  const rows = SAMPLE_USERS.flatMap((u, i) =>
    u.memberships.map((m) => memberRow(m, i + 100, academyIds, familyIds, NOW)),
  );

  it('ACTIVE·LEFT ↔ joined_at, LEFT ↔ left_at', () => {
    for (const row of rows) {
      expect(row.joinedAt != null, row.status).toBe(
        row.status === MemberStatus.ACTIVE || row.status === MemberStatus.LEFT,
      );
      expect(row.leftAt != null, row.status).toBe(row.status === MemberStatus.LEFT);
    }
  });

  it('family_id는 학부모·학생만, 승인 확인 시각은 원장만', () => {
    for (const row of rows) {
      expect(row.familyId != null).toBe(row.role === MemberRole.PARENT || row.role === MemberRole.STUDENT);
      if (row.academyApprovalAckedAt != null) expect(row.role).toBe(MemberRole.CHIEF);
    }
  });

  it('시각은 초 단위로 맞추고 과거다', () => {
    for (const row of rows) {
      for (const at of [row.joinedAt, row.leftAt, row.academyApprovalAckedAt]) {
        if (at) {
          expect(at.getTime() % 1000).toBe(0);
          expect(at.getTime()).toBeLessThan(NOW.getTime());
        }
      }
    }
  });

  it('parent_sky의 기본 학원 = 먼저 합류한 하늘 (2.5 규칙 2 확인용)', () => {
    const parent = SAMPLE_USERS.find((u) => u.loginId === 'parent_sky')!;
    const [sky, sea] = parent.memberships.map((m) => memberRow(m, 1, academyIds, familyIds, NOW));
    expect(sky!.joinedAt!.getTime()).toBeLessThan(sea!.joinedAt!.getTime());
  });

  it('없는 학원·가족 키면 오류', () => {
    const membership = {
      academy: 'sky',
      role: MemberRole.PARENT,
      status: MemberStatus.ACTIVE,
      family: 'sky',
      appliedDaysAgo: 1,
      joinedDaysAgo: 1,
    } as const;
    expect(() => memberRow(membership, 1, academyIds, new Map(), NOW)).toThrow(/키가 맞지 않습니다/);
  });

  it('상태와 합류·퇴사 시각이 어긋난 데이터는 오류', () => {
    const pendingWithJoin = {
      academy: 'sky',
      role: MemberRole.TEACHER,
      status: MemberStatus.PENDING,
      appliedDaysAgo: 3,
      joinedDaysAgo: 1,
    } as const;
    const leftWithoutLeftAt = {
      academy: 'sky',
      role: MemberRole.TEACHER,
      status: MemberStatus.LEFT,
      appliedDaysAgo: 3,
      joinedDaysAgo: 2,
    } as const;
    expect(() => memberRow(pendingWithJoin, 1, academyIds, familyIds, NOW)).toThrow(/시각이 맞지 않습니다/);
    expect(() => memberRow(leftWithoutLeftAt, 1, academyIds, familyIds, NOW)).toThrow(/시각이 맞지 않습니다/);
  });
});

describe('샘플 시각 순서 (QA Y-2, SAMPLE_TIMELINE)', () => {
  const academyIds = new Map<SampleAcademyKey, number>(SAMPLE_ACADEMIES.map((a, i) => [a.key, i + 1]));
  const familyIds = new Map<SampleFamilyKey, number>(SAMPLE_FAMILIES.map((f, i) => [f.key, i + 10]));
  const t = (days: number) => daysAgo(NOW, days).getTime();

  it('학원 신청 ≤ 운영자 처리 ≤ 원장 승인 안내 확인 ≤ 가족 코드 발급', () => {
    expect(t(SAMPLE_TIMELINE.academyCreated)).toBeLessThanOrEqual(t(SAMPLE_TIMELINE.academyReviewed));
    expect(t(SAMPLE_TIMELINE.academyReviewed)).toBeLessThanOrEqual(t(SAMPLE_TIMELINE.chiefApprovalAcked));
    expect(t(SAMPLE_TIMELINE.chiefApprovalAcked)).toBeLessThanOrEqual(t(SAMPLE_TIMELINE.familyCodeIssued));
  });

  it.each(SAMPLE_USERS.map((u) => [u.loginId, u] as const))(
    '%s: user 생성 ≤ 소속 생성 ≤ 합류 ≤ 퇴사, 학원 신청 이후',
    (_, u) => {
      const userCreated = userCreatedAt(u, NOW).getTime();
      for (const m of u.memberships) {
        const row = memberRow(m, 1, academyIds, familyIds, NOW);
        const created = row.createdAt!.getTime();
        expect(userCreated).toBeLessThanOrEqual(created);
        expect(t(SAMPLE_TIMELINE.academyCreated)).toBeLessThanOrEqual(created);
        if (row.joinedAt) expect(created).toBeLessThanOrEqual(row.joinedAt.getTime());
        if (row.leftAt) expect(row.joinedAt!.getTime()).toBeLessThanOrEqual(row.leftAt.getTime());
        if (row.academyApprovalAckedAt)
          expect(row.joinedAt!.getTime()).toBeLessThanOrEqual(row.academyApprovalAckedAt.getTime());
        // 가족 코드 가입은 코드 발급 뒤
        if (m.family) expect(t(SAMPLE_TIMELINE.familyCodeIssued)).toBeLessThanOrEqual(created);
      }
    },
  );
});
