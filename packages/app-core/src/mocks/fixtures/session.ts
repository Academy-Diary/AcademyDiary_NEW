/**
 * 세션 픽스처 (shared `SessionResponseSchema`, 01-auth 3.4). MSW 개발 모드(`?mock=`)·테스트가 같은 값을 쓴다.
 * 이름·학원명은 프로토타입 예시(다온수학학원 등)를 따른다.
 * `selectable`은 서버 계산(01-auth 2.6)을 손으로 적은 값이다: 소속 ACTIVE ∧ (학원 APPROVED ∨ 원장의 PENDING·REJECTED 학원).
 */
import type { ActiveAcademy, SessionMembership, SessionResponse } from '@academy/shared';

const daonChief: SessionMembership = {
  academyId: 3,
  academyName: '다온수학학원',
  academyStatus: 'APPROVED',
  memberId: 45,
  role: 'CHIEF',
  memberStatus: 'ACTIVE',
  selectable: true,
};
const byeolbitTeacher: SessionMembership = {
  academyId: 7,
  academyName: '별빛영어교실',
  academyStatus: 'APPROVED',
  memberId: 81,
  role: 'TEACHER',
  memberStatus: 'ACTIVE',
  selectable: true,
};
const hanbitTeacherPending: SessionMembership = {
  academyId: 9,
  academyName: '한빛과학학원',
  academyStatus: 'APPROVED',
  memberId: 93,
  role: 'TEACHER',
  memberStatus: 'PENDING',
  selectable: false,
};
const saessakSuspended: SessionMembership = {
  academyId: 11,
  academyName: '새싹국어학원',
  academyStatus: 'SUSPENDED',
  memberId: 102,
  role: 'TEACHER',
  memberStatus: 'ACTIVE',
  selectable: false,
};

const APPLIED_AT = '2026-11-30T01:20:00.000Z';

/** 활성 학원 — `selectable`은 목록(`memberships[]`)에만 있다 */
function active(membership: SessionMembership, extra: Partial<ActiveAcademy> = {}): ActiveAcademy {
  const { selectable: _selectable, ...fields } = membership;
  return {
    ...fields,
    rejectReason: null,
    appliedAt: APPLIED_AT,
    reappliedAt: null,
    approvalAckRequired: false,
    ...extra,
  };
}

const chiefUser = {
  id: 12,
  loginId: 'daon_chief',
  name: '김하늘',
  status: 'ACTIVE',
  systemRole: 'USER',
} as const;
const teacherUser = {
  id: 31,
  loginId: 'teacher_lee',
  name: '이수진',
  status: 'ACTIVE',
  systemRole: 'USER',
} as const;
const adminUser = {
  id: 1,
  loginId: 'ops_admin',
  name: '박운영',
  status: 'ACTIVE',
  systemRole: 'ADMIN',
} as const;

function webSession(partial: Omit<SessionResponse, 'product'>): SessionResponse {
  return { product: 'WEB', ...partial };
}

/** 웹 세션 픽스처 — 개발 서버 `?mock=` 이름은 `webScenarios`(scenarios.ts)의 키를 쓴다 */
export const webSessions = {
  /** 원장, 소속 1개 */
  chiefReady: webSession({
    user: chiefUser,
    state: 'READY',
    activeAcademy: active(daonChief),
    memberships: [daonChief],
  }),
  /** 원장, 여러 학원(강사 소속·승인 대기·정지 학원 포함) — 학원 전환 드롭다운 확인용 */
  chiefMulti: webSession({
    user: chiefUser,
    state: 'READY',
    activeAcademy: active(daonChief),
    memberships: [daonChief, byeolbitTeacher, hanbitTeacherPending, saessakSuspended],
  }),
  /** 강사 */
  teacherReady: webSession({
    user: teacherUser,
    state: 'READY',
    activeAcademy: active(byeolbitTeacher),
    memberships: [byeolbitTeacher],
  }),
  /** 원장, 승인 후 처음 (L-S5d) */
  chiefApproved: webSession({
    user: chiefUser,
    state: 'READY',
    activeAcademy: active(daonChief, { approvalAckRequired: true }),
    memberships: [daonChief],
  }),
  /** 원장, 학원 승인 대기 (L-S5a) */
  chiefPending: webSession({
    user: chiefUser,
    state: 'ACADEMY_PENDING',
    activeAcademy: active({ ...daonChief, academyStatus: 'PENDING' }),
    memberships: [{ ...daonChief, academyStatus: 'PENDING' }],
  }),
  /** 원장, 재신청 후 승인 대기 (L-S5a "재신청일") */
  chiefReapplied: webSession({
    user: chiefUser,
    state: 'ACADEMY_PENDING',
    activeAcademy: active(
      { ...daonChief, academyStatus: 'PENDING' },
      { reappliedAt: '2026-12-02T05:00:00.000Z' },
    ),
    memberships: [{ ...daonChief, academyStatus: 'PENDING' }],
  }),
  /** 원장, 학원 반려 (L-S6a) */
  chiefRejected: webSession({
    user: chiefUser,
    state: 'ACADEMY_REJECTED',
    activeAcademy: active(
      { ...daonChief, academyStatus: 'REJECTED' },
      { rejectReason: '사업자 정보와 학원 이름이 일치하지 않아요.' },
    ),
    memberships: [{ ...daonChief, academyStatus: 'REJECTED' }],
  }),
  /** 원장, 반려 사유 없음 */
  chiefRejectedNoReason: webSession({
    user: chiefUser,
    state: 'ACADEMY_REJECTED',
    activeAcademy: active({ ...daonChief, academyStatus: 'REJECTED' }),
    memberships: [{ ...daonChief, academyStatus: 'REJECTED' }],
  }),
  /** 원장, 학원 정지 (L-S6c — 원장 문구) */
  chiefSuspended: webSession({
    user: chiefUser,
    state: 'ACADEMY_SUSPENDED',
    activeAcademy: active({ ...daonChief, academyStatus: 'SUSPENDED' }),
    memberships: [{ ...daonChief, academyStatus: 'SUSPENDED', selectable: false }],
  }),
  /** 강사, 소속 승인 대기 (L-S5b, 다른 소속 없음) */
  teacherPending: webSession({
    user: teacherUser,
    state: 'MEMBERSHIP_PENDING',
    activeAcademy: active(hanbitTeacherPending),
    memberships: [hanbitTeacherPending],
  }),
  /** 강사, 소속 승인 대기 + 다른 소속 있음 ([다른 학원 선택] 표시) */
  teacherPendingMulti: webSession({
    user: teacherUser,
    state: 'MEMBERSHIP_PENDING',
    activeAcademy: active(hanbitTeacherPending),
    memberships: [hanbitTeacherPending, byeolbitTeacher],
  }),
  /** 강사, 소속 반려 (L-S6b) — 반려 소속은 memberships에 없다(7.6) */
  teacherRejected: webSession({
    user: teacherUser,
    state: 'MEMBERSHIP_REJECTED',
    activeAcademy: active({ ...hanbitTeacherPending, memberStatus: 'REJECTED' }),
    memberships: [byeolbitTeacher],
  }),
  /** 강사, 학원 정지 (L-S6c — 강사 문구) */
  teacherSuspended: webSession({
    user: teacherUser,
    state: 'ACADEMY_SUSPENDED',
    activeAcademy: active(saessakSuspended),
    memberships: [saessakSuspended],
  }),
  /**
   * 강사, 사용 중 소속 해제 (L-S6d — 학원명 있음). 해제된 학원은 `memberships`에 없다(01-auth 2.6).
   * 다른 소속은 정지 학원뿐(`selectable = false`) → [다른 학원 선택] 없음(01-auth 화면 8.4 D-2)
   */
  teacherInactive: webSession({
    user: teacherUser,
    state: 'MEMBERSHIP_INACTIVE',
    activeAcademy: active({ ...byeolbitTeacher, memberStatus: 'LEFT' }),
    memberships: [saessakSuspended],
  }),
  /** 소속 해제 방어 경우: `activeAcademy = null`(01-auth 3.4 — 학원명 없는 문장). 선택 가능한 다른 소속 있음 */
  membershipInactiveNull: webSession({
    user: teacherUser,
    state: 'MEMBERSHIP_INACTIVE',
    activeAcademy: null,
    memberships: [byeolbitTeacher],
  }),
  /** 웹에서 쓸 소속 없음 (L-S9) */
  noAcademy: webSession({
    user: { ...teacherUser, name: '정민재', loginId: 'parent_jung' },
    state: 'NO_ACADEMY',
    activeAcademy: null,
    memberships: [],
  }),
  /** 운영자 (학원 소속 없음 → 운영자 영역) */
  admin: webSession({ user: adminUser, state: 'NO_ACADEMY', activeAcademy: null, memberships: [] }),
  /** 운영자 + 원장 소속 (학원 화면 ↔ 운영자 영역 이동) */
  adminChief: webSession({
    user: adminUser,
    state: 'READY',
    activeAcademy: active(daonChief),
    memberships: [daonChief],
  }),
} satisfies Record<string, SessionResponse>;

export type WebSessionFixture = keyof typeof webSessions;
