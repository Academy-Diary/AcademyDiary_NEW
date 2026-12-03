/**
 * 모바일 세션 픽스처 (00-common 7.6 형태, product = MOBILE). MSW 개발 모드(`?mock=`)·테스트가 같은 값을 쓴다.
 * 이름·학원명은 프로토타입 예시(다온수학학원·별빛영어교실)를 따른다.
 */
import type { ActiveAcademy, Session, SessionMembership } from '../../auth/contracts.js';

const daonParent: SessionMembership = {
  academyId: 3,
  academyName: '다온수학학원',
  academyStatus: 'APPROVED',
  memberId: 52,
  role: 'PARENT',
  memberStatus: 'ACTIVE',
};
const byeolbitParent: SessionMembership = {
  academyId: 7,
  academyName: '별빛영어교실',
  academyStatus: 'APPROVED',
  memberId: 88,
  role: 'PARENT',
  memberStatus: 'ACTIVE',
};
const daonStudent: SessionMembership = {
  academyId: 3,
  academyName: '다온수학학원',
  academyStatus: 'APPROVED',
  memberId: 53,
  role: 'STUDENT',
  memberStatus: 'ACTIVE',
};
const daonChief: SessionMembership = { ...daonParent, memberId: 45, role: 'CHIEF' };

function active(membership: SessionMembership): ActiveAcademy {
  return {
    ...membership,
    rejectReason: null,
    appliedAt: null,
    reappliedAt: null,
    approvalAckRequired: false,
  };
}

const parentUser = {
  id: 40,
  loginId: 'parent_jung',
  name: '정민재',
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
const studentUser = {
  id: 41,
  loginId: 'student_harin',
  name: '정하린',
  status: 'ACTIVE',
  systemRole: 'USER',
} as const;

function mobileSession(partial: Omit<Session, 'product'>): Session {
  return { product: 'MOBILE', ...partial };
}

const suspended = (m: SessionMembership): SessionMembership => ({
  ...m,
  academyStatus: 'SUSPENDED',
});

/** 모바일 세션 픽스처 — 개발 서버 `?mock=` 이름은 픽스처 키가 아니라 `mobileScenarios`(scenarios.ts)의 키를 쓴다 */
export const mobileSessions = {
  /** 학부모, 소속 1개 → 출석 탭 */
  parentReady: mobileSession({
    user: parentUser,
    state: 'READY',
    activeAcademy: active(daonParent),
    memberships: [daonParent],
  }),
  /** 학부모, 학원 2개 (학원 전환 확인용) */
  parentMulti: mobileSession({
    user: parentUser,
    state: 'READY',
    activeAcademy: active(daonParent),
    memberships: [daonParent, byeolbitParent],
  }),
  /** 학생 → 출석 탭 */
  studentReady: mobileSession({
    user: studentUser,
    state: 'READY',
    activeAcademy: active(daonStudent),
    memberships: [daonStudent],
  }),
  /** 학생, 만 14세 미만 보호자 동의 대기 (L-S5c) */
  studentConsent: mobileSession({
    user: { ...studentUser, status: 'PENDING_CONSENT' },
    state: 'CONSENT_PENDING',
    activeAcademy: active(daonStudent),
    memberships: [daonStudent],
  }),
  /** 학부모, 학원 정지 (L-S6c, 다른 소속 없음) */
  parentSuspended: mobileSession({
    user: parentUser,
    state: 'ACADEMY_SUSPENDED',
    activeAcademy: active(suspended(daonParent)),
    memberships: [suspended(daonParent)],
  }),
  /** 학부모, 학원 정지 + 다른 소속 있음 ([다른 학원 선택]) */
  parentSuspendedMulti: mobileSession({
    user: parentUser,
    state: 'ACADEMY_SUSPENDED',
    activeAcademy: active(suspended(daonParent)),
    memberships: [suspended(daonParent), byeolbitParent],
  }),
  /** 모바일에서 쓸 소속 없음 (L-S9 — 예: 원장이 앱에 로그인) */
  mobileNoAcademy: mobileSession({
    user: { ...parentUser, name: '김하늘', loginId: 'daon_chief' },
    state: 'NO_ACADEMY',
    activeAcademy: null,
    memberships: [],
  }),
  /** 운영자, 학원 소속 없음 → 모바일은 운영자 영역 없이 L-S9 (01-auth 3장 판정 1 모바일 열) */
  admin: mobileSession({
    user: adminUser,
    state: 'NO_ACADEMY',
    activeAcademy: null,
    memberships: [],
  }),
  /** 잘못된 데이터: READY인데 원장 역할 → 탭에 들어가지 않고 L-S9 */
  mobileWrongRole: mobileSession({
    user: { ...parentUser, name: '김하늘', loginId: 'daon_chief' },
    state: 'READY',
    activeAcademy: active(daonChief),
    memberships: [daonChief],
  }),
} satisfies Record<string, Session>;

export type MobileSessionFixture = keyof typeof mobileSessions;
