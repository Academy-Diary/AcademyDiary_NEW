import {
  AcademyStatus,
  ActiveAcademySchema,
  AuthProduct,
  MemberRole,
  MemberStatus,
  SessionMembershipSchema,
  SessionState,
  UserStatus,
} from '@academy/shared';

import {
  canKeepOnRefresh,
  computeSessionState,
  isListedMembership,
  isSelectableMembership,
  type MembershipRecord,
  rolesForProduct,
  selectDefaultAcademyId,
  toActiveAcademy,
  toSessionMemberships,
} from './session-state.js';

const { WEB, MOBILE } = AuthProduct;
const day = (n: number) => new Date(Date.UTC(2026, 11, n));

let nextId = 1;
function member(overrides: Partial<MembershipRecord> = {}): MembershipRecord {
  const id = nextId++;
  const status = overrides.memberStatus ?? MemberStatus.ACTIVE;
  return {
    memberId: id,
    academyId: 100 + id,
    academyName: `학원${id}`,
    academyStatus: AcademyStatus.APPROVED,
    role: MemberRole.TEACHER,
    memberStatus: status,
    joinedAt: status === MemberStatus.ACTIVE || status === MemberStatus.LEFT ? day(2) : null,
    createdAt: day(1),
    academyApprovalAckedAt: null,
    academyRejectReason: null,
    academyCreatedAt: day(1),
    academyReappliedAt: null,
    ...overrides,
  };
}

const stateOf = (m: MembershipRecord | null, product: AuthProduct = WEB, userStatus: UserStatus = UserStatus.ACTIVE) =>
  computeSessionState({ product, userStatus, academyId: m?.academyId ?? 999, membership: m });

describe('computeSessionState (01-auth 2.4)', () => {
  it('제품별 역할: WEB = 원장·강사, MOBILE = 학부모·학생', () => {
    expect(rolesForProduct(WEB)).toEqual([MemberRole.CHIEF, MemberRole.TEACHER]);
    expect(rolesForProduct(MOBILE)).toEqual([MemberRole.PARENT, MemberRole.STUDENT]);
  });

  it('9종 상태를 각각 판정한다', () => {
    const parent = (o: Partial<MembershipRecord>) => member({ role: MemberRole.PARENT, ...o });
    expect(stateOf(member(), MOBILE, UserStatus.PENDING_CONSENT)).toBe(SessionState.CONSENT_PENDING);
    expect(computeSessionState({ product: WEB, userStatus: UserStatus.ACTIVE, academyId: null, membership: null })).toBe(
      SessionState.NO_ACADEMY,
    );
    expect(stateOf(member({ memberStatus: MemberStatus.LEFT }))).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(stateOf(member({ academyStatus: AcademyStatus.SUSPENDED }))).toBe(SessionState.ACADEMY_SUSPENDED);
    expect(stateOf(member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.REJECTED }))).toBe(
      SessionState.ACADEMY_REJECTED,
    );
    expect(stateOf(member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING }))).toBe(
      SessionState.ACADEMY_PENDING,
    );
    expect(stateOf(member({ memberStatus: MemberStatus.REJECTED }))).toBe(SessionState.MEMBERSHIP_REJECTED);
    expect(stateOf(member({ memberStatus: MemberStatus.PENDING }))).toBe(SessionState.MEMBERSHIP_PENDING);
    expect(stateOf(parent({}), MOBILE)).toBe(SessionState.READY);
  });

  it('소속 행이 없거나 다른 학원 행이면 MEMBERSHIP_INACTIVE', () => {
    expect(computeSessionState({ product: WEB, userStatus: UserStatus.ACTIVE, academyId: 5, membership: null })).toBe(
      SessionState.MEMBERSHIP_INACTIVE,
    );
    const other = member({ academyId: 6 });
    expect(computeSessionState({ product: WEB, userStatus: UserStatus.ACTIVE, academyId: 5, membership: other })).toBe(
      SessionState.MEMBERSHIP_INACTIVE,
    );
  });

  it('다른 제품 역할의 소속 → MEMBERSHIP_INACTIVE (학원 상태보다 먼저)', () => {
    expect(stateOf(member({ role: MemberRole.PARENT }), WEB)).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(stateOf(member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.SUSPENDED }), MOBILE)).toBe(
      SessionState.MEMBERSHIP_INACTIVE,
    );
  });

  it('WEB은 CONSENT_PENDING을 건너뛴다 — aid 없으면 NO_ACADEMY, 있으면 그다음 규칙', () => {
    expect(
      computeSessionState({ product: WEB, userStatus: UserStatus.PENDING_CONSENT, academyId: null, membership: null }),
    ).toBe(SessionState.NO_ACADEMY);
    expect(stateOf(member(), WEB, UserStatus.PENDING_CONSENT)).toBe(SessionState.READY);
  });

  it('MOBILE 동의 대기는 aid·소속과 무관하게 CONSENT_PENDING이 가장 먼저', () => {
    expect(
      computeSessionState({ product: MOBILE, userStatus: UserStatus.PENDING_CONSENT, academyId: null, membership: null }),
    ).toBe(SessionState.CONSENT_PENDING);
    expect(stateOf(member({ role: MemberRole.STUDENT, memberStatus: MemberStatus.LEFT }), MOBILE, UserStatus.PENDING_CONSENT)).toBe(
      SessionState.CONSENT_PENDING,
    );
  });

  it('겹치는 조건은 표 순서대로: LEFT > 학원 정지 > 반려 > 대기 > 소속 반려 > 소속 대기', () => {
    expect(stateOf(member({ memberStatus: MemberStatus.LEFT, academyStatus: AcademyStatus.SUSPENDED }))).toBe(
      SessionState.MEMBERSHIP_INACTIVE,
    );
    expect(stateOf(member({ memberStatus: MemberStatus.REJECTED, academyStatus: AcademyStatus.SUSPENDED }))).toBe(
      SessionState.ACADEMY_SUSPENDED,
    );
    expect(stateOf(member({ memberStatus: MemberStatus.PENDING, academyStatus: AcademyStatus.REJECTED }))).toBe(
      SessionState.ACADEMY_REJECTED,
    );
    expect(stateOf(member({ memberStatus: MemberStatus.PENDING, academyStatus: AcademyStatus.PENDING }))).toBe(
      SessionState.ACADEMY_PENDING,
    );
  });

  it('정의되지 않은 학원·소속 상태는 READY가 아니라 닫힌 쪽 MEMBERSHIP_INACTIVE (QA Y-1)', () => {
    expect(stateOf(member({ academyStatus: 'CLOSED' as never }))).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(stateOf(member({ memberStatus: 'SUSPENDED' as never }))).toBe(SessionState.MEMBERSHIP_INACTIVE);
  });
});

describe('목록 표시 · 선택 가능 · 재발급 유지 (01-auth 2.6)', () => {
  it('목록: 이 제품 역할 ∧ LEFT·REJECTED 아님', () => {
    expect(isListedMembership(member(), WEB)).toBe(true);
    expect(isListedMembership(member({ memberStatus: MemberStatus.PENDING }), WEB)).toBe(true);
    expect(isListedMembership(member({ memberStatus: MemberStatus.LEFT }), WEB)).toBe(false);
    expect(isListedMembership(member({ memberStatus: MemberStatus.REJECTED }), WEB)).toBe(false);
    expect(isListedMembership(member(), MOBILE)).toBe(false);
  });

  it.each([
    ['강사·승인 학원·ACTIVE', {}, true],
    ['원장·승인 대기 학원', { role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING }, true],
    ['원장·반려 학원', { role: MemberRole.CHIEF, academyStatus: AcademyStatus.REJECTED }, true],
    ['원장·정지 학원', { role: MemberRole.CHIEF, academyStatus: AcademyStatus.SUSPENDED }, false],
    ['강사·정지 학원', { academyStatus: AcademyStatus.SUSPENDED }, false],
    ['강사·승인 대기 학원', { academyStatus: AcademyStatus.PENDING }, false],
    ['강사·반려 학원', { academyStatus: AcademyStatus.REJECTED }, false],
    ['강사 소속 대기', { memberStatus: MemberStatus.PENDING }, false],
    ['소속 LEFT', { memberStatus: MemberStatus.LEFT }, false],
  ] as const)('선택 가능 — %s → %s', (_, overrides, expected) => {
    expect(isSelectableMembership(member(overrides), WEB)).toBe(expected);
  });

  it('선택 가능: 다른 제품 역할은 false', () => {
    expect(isSelectableMembership(member({ role: MemberRole.PARENT }), WEB)).toBe(false);
    expect(isSelectableMembership(member({ role: MemberRole.PARENT }), MOBILE)).toBe(true);
  });

  it('재발급 유지: 이 제품 역할의 행이면 상태 무관(LEFT·REJECTED 포함), 없거나 다른 제품이면 false', () => {
    expect(canKeepOnRefresh(member({ memberStatus: MemberStatus.LEFT }), WEB)).toBe(true);
    expect(canKeepOnRefresh(member({ memberStatus: MemberStatus.REJECTED }), WEB)).toBe(true);
    expect(canKeepOnRefresh(member(), MOBILE)).toBe(false);
    expect(canKeepOnRefresh(null, WEB)).toBe(false);
  });
});

describe('selectDefaultAcademyId (01-auth 2.5)', () => {
  const noLast = { lastWebAcademyId: null, lastMobileAcademyId: null };

  it('1단계: 제품별 last 학원이 이 제품 역할이고 LEFT·REJECTED가 아니면 그 학원(정지·대기여도)', () => {
    const early = member({ joinedAt: day(1) });
    const last = member({ academyStatus: AcademyStatus.SUSPENDED, joinedAt: day(5) });
    expect(selectDefaultAcademyId(WEB, { ...noLast, lastWebAcademyId: last.academyId }, [early, last])).toBe(last.academyId);
    const pending = member({ memberStatus: MemberStatus.PENDING });
    expect(selectDefaultAcademyId(WEB, { ...noLast, lastWebAcademyId: pending.academyId }, [early, pending])).toBe(
      pending.academyId,
    );
  });

  it('1단계: 다른 제품의 last 값은 보지 않는다 (WEB ↔ MOBILE)', () => {
    const early = member({ joinedAt: day(1) });
    const later = member({ joinedAt: day(5) });
    expect(selectDefaultAcademyId(WEB, { ...noLast, lastMobileAcademyId: later.academyId }, [early, later])).toBe(
      early.academyId,
    );
    const parentEarly = member({ role: MemberRole.PARENT, joinedAt: day(1) });
    const parentLater = member({ role: MemberRole.PARENT, joinedAt: day(5) });
    const both = { lastWebAcademyId: parentLater.academyId, lastMobileAcademyId: null };
    expect(selectDefaultAcademyId(MOBILE, both, [parentEarly, parentLater])).toBe(parentEarly.academyId);
  });

  it('1단계(MOBILE): lastMobileAcademyId가 2단계 학원과 달라도 그 학원 (QA Y-2)', () => {
    const early = member({ role: MemberRole.STUDENT, joinedAt: day(1) });
    const last = member({ role: MemberRole.STUDENT, joinedAt: day(5) });
    const ids = { lastWebAcademyId: early.academyId, lastMobileAcademyId: last.academyId };
    expect(selectDefaultAcademyId(MOBILE, ids, [early, last])).toBe(last.academyId);
  });

  it('1단계: last가 LEFT·REJECTED·다른 제품 역할·소속 없음이면 2단계로', () => {
    const ready = member({ joinedAt: day(3) });
    for (const last of [
      member({ memberStatus: MemberStatus.LEFT }),
      member({ memberStatus: MemberStatus.REJECTED }),
      member({ role: MemberRole.PARENT }),
    ]) {
      expect(selectDefaultAcademyId(WEB, { ...noLast, lastWebAcademyId: last.academyId }, [ready, last])).toBe(
        ready.academyId,
      );
    }
    expect(selectDefaultAcademyId(WEB, { ...noLast, lastWebAcademyId: 9999 }, [ready])).toBe(ready.academyId);
  });

  it('2단계: 승인 학원 ∧ ACTIVE 중 joined_at 가장 이른 것, 같으면 소속 id 작은 것', () => {
    const a = member({ joinedAt: day(4) });
    const b = member({ joinedAt: day(2) });
    const c = member({ joinedAt: day(2) });
    const pendingAcademy = member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING, joinedAt: day(1) });
    expect(selectDefaultAcademyId(WEB, noLast, [a, c, pendingAcademy, b])).toBe(b.academyId);
  });

  it('3단계: LEFT 아닌 소속 중 created_at 가장 늦은 것(같으면 소속 id 큰 것) — 원장 대기·강사 반려', () => {
    const chiefPending = member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING, createdAt: day(3) });
    const rejected = member({ memberStatus: MemberStatus.REJECTED, createdAt: day(5) });
    const rejectedSameTime = member({ memberStatus: MemberStatus.REJECTED, createdAt: day(5) });
    const left = member({ memberStatus: MemberStatus.LEFT, createdAt: day(9) });
    expect(selectDefaultAcademyId(WEB, noLast, [rejectedSameTime, chiefPending, left, rejected])).toBe(
      rejectedSameTime.academyId,
    );
    expect(selectDefaultAcademyId(WEB, noLast, [chiefPending, left])).toBe(chiefPending.academyId);
  });

  it('4단계: 이 제품 역할 소속이 없거나 LEFT뿐이면 null', () => {
    expect(selectDefaultAcademyId(WEB, noLast, [])).toBeNull();
    expect(selectDefaultAcademyId(WEB, noLast, [member({ role: MemberRole.STUDENT })])).toBeNull();
    expect(selectDefaultAcademyId(MOBILE, noLast, [member({ role: MemberRole.STUDENT, memberStatus: MemberStatus.LEFT })])).toBeNull();
  });
});

describe('toActiveAcademy (01-auth 3.4)', () => {
  it('원장: 신청 정보·반려 사유를 담고 스키마를 통과한다', () => {
    const m = member({
      role: MemberRole.CHIEF,
      academyStatus: AcademyStatus.REJECTED,
      academyRejectReason: '서류 보완',
      academyCreatedAt: day(1),
      academyReappliedAt: day(3),
    });
    const active = toActiveAcademy(m, WEB);
    // 키 집합까지 정확히 비교 — 조회 전용 열(joinedAt 등)이 응답 객체에 섞이면 실패 (QA I-1)
    expect(active).toStrictEqual({
      academyId: m.academyId,
      academyName: m.academyName,
      academyStatus: AcademyStatus.REJECTED,
      memberId: m.memberId,
      role: MemberRole.CHIEF,
      memberStatus: MemberStatus.ACTIVE,
      rejectReason: '서류 보완',
      appliedAt: day(1).toISOString(),
      reappliedAt: day(3).toISOString(),
      approvalAckRequired: false,
    });
    expect(ActiveAcademySchema.safeParse(active).success).toBe(true);
  });

  it('원장 외 역할은 신청 정보가 모두 null (학원이 반려여도)', () => {
    const m = member({ academyStatus: AcademyStatus.REJECTED, academyRejectReason: '사유', academyReappliedAt: day(3) });
    expect(toActiveAcademy(m, WEB)).toMatchObject({ rejectReason: null, appliedAt: null, reappliedAt: null });
    expect(Object.keys(toActiveAcademy(m, WEB)!).sort()).toEqual(Object.keys(ActiveAcademySchema.shape).sort());
  });

  it('반려 사유는 학원 REJECTED일 때만 (원장이라도)', () => {
    const m = member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.APPROVED, academyRejectReason: '옛 사유' });
    expect(toActiveAcademy(m, WEB)?.rejectReason).toBeNull();
  });

  it('approvalAckRequired: 승인 학원 ∧ 원장 ∧ 확인 전만 true', () => {
    expect(toActiveAcademy(member({ role: MemberRole.CHIEF }), WEB)?.approvalAckRequired).toBe(true);
    expect(toActiveAcademy(member({ role: MemberRole.CHIEF, academyApprovalAckedAt: day(3) }), WEB)?.approvalAckRequired).toBe(
      false,
    );
    expect(toActiveAcademy(member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING }), WEB)?.approvalAckRequired).toBe(
      false,
    );
    expect(toActiveAcademy(member(), WEB)?.approvalAckRequired).toBe(false);
  });

  it('LEFT·REJECTED 소속도 담고, 행이 없거나 다른 제품 역할이면 null', () => {
    expect(toActiveAcademy(member({ memberStatus: MemberStatus.LEFT }), WEB)?.memberStatus).toBe(MemberStatus.LEFT);
    expect(toActiveAcademy(member({ memberStatus: MemberStatus.REJECTED }), WEB)?.memberStatus).toBe(MemberStatus.REJECTED);
    expect(toActiveAcademy(null, WEB)).toBeNull();
    expect(toActiveAcademy(member({ role: MemberRole.PARENT }), WEB)).toBeNull();
  });
});

describe('toSessionMemberships', () => {
  it('목록 표시만 담고 selectable을 계산한다 (스키마 통과)', () => {
    const chiefPending = member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING });
    const teacherPending = member({ memberStatus: MemberStatus.PENDING });
    const left = member({ memberStatus: MemberStatus.LEFT });
    const parent = member({ role: MemberRole.PARENT });
    const list = toSessionMemberships([chiefPending, teacherPending, left, parent], WEB);
    const item = (m: MembershipRecord, selectable: boolean) => ({
      academyId: m.academyId,
      academyName: m.academyName,
      academyStatus: m.academyStatus,
      memberId: m.memberId,
      role: m.role,
      memberStatus: m.memberStatus,
      selectable,
    });
    // 키 집합까지 정확히 — 원장 전용 필드·조회 전용 열이 목록 항목에 섞이면 실패 (QA I-1)
    expect(list).toStrictEqual([item(chiefPending, true), item(teacherPending, false)]);
    for (const entry of list) expect(SessionMembershipSchema.safeParse(entry).success).toBe(true);
  });
});
