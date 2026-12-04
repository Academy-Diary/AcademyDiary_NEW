/**
 * 개발용 샘플 데이터 (`db:seed:sample`) — **로컬 개발 전용**. 실서버·테스트 DB에 넣지 않는다.
 * 기준: DBA 제안서 10.3 ②, backend 계획 1-1-auth.md D2 + frontend 요청 ④(상태별 계정), 01-auth 2.4(세션 state 9개)·2.6.
 *
 * - 비밀번호는 코드에 두지 않는다: 샘플 계정 전원이 env `SEED_SAMPLE_PASSWORD` 하나를 쓴다.
 * - 이메일은 예시 도메인(`example.com` — 실제 발송 대상 아님), 휴대폰은 `010`+`0000`+4자리 가짜 번호.
 * - `expected`는 로그인 직후 세션 `state`의 **기대값**(01-auth 2.4·2.5 규칙으로 손으로 계산한 것 — 확인용 문서).
 *   판정 코드는 backend(A4)가 소유한다. 이 값은 시드 결과를 수동·e2e로 확인할 때 대조표로 쓴다.
 * - 날짜: `birthDate`는 KST 달력 날짜, 시각은 실행 시점 기준 "n일 전"(UTC). 순서는 `SAMPLE_TIMELINE` 주석 참고.
 * - 계정·기대 state 표, `MEMBERSHIP_INACTIVE` 수동 절차: docs/dba/changes/2026-12-03-d2-seed.md
 */
import { AcademyStatus, MemberRole, MemberStatus, type SessionState, UserStatus } from '@academy/shared';

/**
 * 샘플 시각 순서 (n일 전, 클수록 과거) — QA Y-2:
 * 학원 신청 = 원장 가입·소속(45) → 운영자 처리(40) → 원장 승인 안내 확인(39) → 가족 코드 발급(35)
 * → 강사 신청(`appliedDaysAgo`) ≥ 승인(`joinedDaysAgo`) / 학부모·학생은 코드 가입 = 바로 ACTIVE(신청 = 합류)
 * → 퇴사(`leftDaysAgo`). `user.created_at` = 그 사람의 가장 이른 소속 신청 시각.
 */
export const SAMPLE_TIMELINE = {
  academyCreated: 45,
  academyReviewed: 40,
  chiefApprovalAcked: 39,
  familyCodeIssued: 35,
} as const;

export type SampleAcademyKey = 'sky' | 'sea' | 'star' | 'cloud' | 'forest';
export type SampleFamilyKey = 'sky' | 'sea';

export interface SampleAcademy {
  key: SampleAcademyKey;
  name: string;
  status: AcademyStatus;
  /** `REJECTED`일 때만 */
  rejectReason?: string;
}

export interface SampleFamily {
  key: SampleFamilyKey;
  academy: SampleAcademyKey;
  /** 대문자, 12자 이하 (`ck_family_code_upper`). 실제 발급 코드와 겹치지 않게 `SEED` 접두 */
  code: string;
  label: string;
}

export interface SampleMembership {
  academy: SampleAcademyKey;
  role: MemberRole;
  status: MemberStatus;
  /** 학부모·학생만 */
  family?: SampleFamilyKey;
  /** 소속 행이 생긴 시각(가입·신청, `academy_member.created_at`) = 지금 − n일 */
  appliedDaysAgo: number;
  /** 처음 ACTIVE가 된 시각 = 지금 − n일. ACTIVE·LEFT만(그 밖은 없음), `appliedDaysAgo` 이하 */
  joinedDaysAgo?: number;
  /** LEFT만: 퇴원·퇴사 시각 = 지금 − n일 */
  leftDaysAgo?: number;
  /** 원장만: 학원 승인 안내(L-S5d)를 이미 확인했는지. false면 `approvalAckRequired` 확인용 */
  approvalAcked?: boolean;
}

export interface SampleUser {
  loginId: string;
  name: string;
  status: UserStatus;
  /** 학생만 (KST 'YYYY-MM-DD') */
  birthDate?: string;
  /** 원장·강사·학부모만 */
  email?: string;
  phone?: string;
  memberships: SampleMembership[];
  /** 로그인 직후 기대 state (product별). 없는 제품은 확인 대상 아님 */
  expected: Partial<Record<'WEB' | 'MOBILE', SessionState>>;
  /** 확인 방법 메모 (D2 기록 문서 3장 표·수동 테스트용) */
  note: string;
}

export const SAMPLE_ACADEMIES: readonly SampleAcademy[] = [
  { key: 'sky', name: '하늘수학학원(샘플)', status: AcademyStatus.APPROVED },
  { key: 'sea', name: '바다영어학원(샘플)', status: AcademyStatus.APPROVED },
  { key: 'star', name: '별빛과학학원(샘플)', status: AcademyStatus.PENDING },
  {
    key: 'cloud',
    name: '구름국어학원(샘플)',
    status: AcademyStatus.REJECTED,
    rejectReason: '사업자 정보를 확인할 수 없음(샘플)',
  },
  { key: 'forest', name: '숲코딩학원(샘플)', status: AcademyStatus.SUSPENDED },
];

export const SAMPLE_FAMILIES: readonly SampleFamily[] = [
  { key: 'sky', academy: 'sky', code: 'SEEDSKY01', label: '하늘 샘플 가족' },
  { key: 'sea', academy: 'sea', code: 'SEEDSEA01', label: '바다 샘플 가족' },
];

/** 원장: 학원 신청과 동시에 소속 ACTIVE (제안서 3.2 원장 가입 트랜잭션) */
const chief = (academy: SampleAcademyKey, approvalAcked = true): SampleMembership => ({
  academy,
  role: MemberRole.CHIEF,
  status: MemberStatus.ACTIVE,
  appliedDaysAgo: SAMPLE_TIMELINE.academyCreated,
  joinedDaysAgo: SAMPLE_TIMELINE.academyCreated,
  approvalAcked,
});

/** 학부모·학생: 가족 코드 가입 = 원장 승인 없이 바로 ACTIVE (신청 = 합류) */
const byCode = (
  academy: SampleAcademyKey,
  role: typeof MemberRole.PARENT | typeof MemberRole.STUDENT,
  family: SampleFamilyKey,
  daysAgo: number,
): SampleMembership => ({
  academy,
  role,
  status: MemberStatus.ACTIVE,
  family,
  appliedDaysAgo: daysAgo,
  joinedDaysAgo: daysAgo,
});

export const SAMPLE_USERS: readonly SampleUser[] = [
  // ── WEB: 원장 ──
  {
    loginId: 'chief_sky',
    name: '김하늘',
    status: UserStatus.ACTIVE,
    email: 'chief_sky@example.com',
    phone: '01000000001',
    memberships: [chief('sky')],
    expected: { WEB: 'READY', MOBILE: 'NO_ACADEMY' },
    note: '승인된 학원 원장. MOBILE 로그인은 다른 제품 역할뿐이라 NO_ACADEMY(L-S9)',
  },
  {
    loginId: 'chief_sea',
    name: '박바다',
    status: UserStatus.ACTIVE,
    email: 'chief_sea@example.com',
    phone: '01000000002',
    memberships: [chief('sea', false)],
    expected: { WEB: 'READY' },
    note: '승인 안내 미확인 → READY + approvalAckRequired (L-S5d)',
  },
  {
    loginId: 'chief_pending',
    name: '최별빛',
    status: UserStatus.ACTIVE,
    email: 'chief_pending@example.com',
    memberships: [chief('star')],
    expected: { WEB: 'ACADEMY_PENDING' },
    note: '학원 승인 대기 (L-S5a). 원장 본인이라 selectable = true',
  },
  {
    loginId: 'chief_rejected',
    name: '정구름',
    status: UserStatus.ACTIVE,
    email: 'chief_rejected@example.com',
    memberships: [chief('cloud')],
    expected: { WEB: 'ACADEMY_REJECTED' },
    note: '학원 반려 (L-S6a), 반려 사유 있음',
  },
  {
    loginId: 'chief_suspended',
    name: '한숲',
    status: UserStatus.ACTIVE,
    email: 'chief_suspended@example.com',
    memberships: [chief('forest')],
    expected: { WEB: 'ACADEMY_SUSPENDED' },
    note: '학원 정지 (L-S6c). selectable = false',
  },
  // ── WEB: 강사 ──
  {
    loginId: 'teacher_active',
    name: '이강사',
    status: UserStatus.ACTIVE,
    email: 'teacher_active@example.com',
    phone: '01000000011',
    memberships: [
      {
        academy: 'sky',
        role: MemberRole.TEACHER,
        status: MemberStatus.ACTIVE,
        appliedDaysAgo: 22,
        joinedDaysAgo: 20,
      },
      { academy: 'sea', role: MemberRole.TEACHER, status: MemberStatus.PENDING, appliedDaysAgo: 3 },
    ],
    expected: { WEB: 'READY' },
    note: '하늘 ACTIVE + 바다 승인 대기 → 목록 2개, 바다는 selectable = false(전환 409)',
  },
  {
    loginId: 'teacher_pending',
    name: '오대기',
    status: UserStatus.ACTIVE,
    email: 'teacher_pending@example.com',
    memberships: [{ academy: 'sky', role: MemberRole.TEACHER, status: MemberStatus.PENDING, appliedDaysAgo: 3 }],
    expected: { WEB: 'MEMBERSHIP_PENDING' },
    note: '강사 승인 대기 (L-S5b)',
  },
  {
    loginId: 'teacher_rejected',
    name: '유반려',
    status: UserStatus.ACTIVE,
    email: 'teacher_rejected@example.com',
    memberships: [
      {
        academy: 'sky',
        role: MemberRole.TEACHER,
        status: MemberStatus.REJECTED,
        appliedDaysAgo: 10,
      },
    ],
    expected: { WEB: 'MEMBERSHIP_REJECTED' },
    note: '강사 반려 (L-S6b) — 기본 학원 규칙 3이 REJECTED 소속을 고름',
  },
  {
    loginId: 'teacher_left',
    name: '서퇴사',
    status: UserStatus.ACTIVE,
    email: 'teacher_left@example.com',
    memberships: [
      {
        academy: 'sky',
        role: MemberRole.TEACHER,
        status: MemberStatus.LEFT,
        appliedDaysAgo: 32,
        joinedDaysAgo: 30,
        leftDaysAgo: 1,
      },
    ],
    expected: { WEB: 'NO_ACADEMY' },
    note: 'LEFT 소속만 → 기본 학원 없음·memberships 빈 목록 (L-S9)',
  },
  {
    loginId: 'teacher_leaving',
    name: '문이동',
    status: UserStatus.ACTIVE,
    email: 'teacher_leaving@example.com',
    memberships: [
      {
        academy: 'sea',
        role: MemberRole.TEACHER,
        status: MemberStatus.ACTIVE,
        appliedDaysAgo: 17,
        joinedDaysAgo: 15,
      },
    ],
    expected: { WEB: 'READY' },
    note: 'MEMBERSHIP_INACTIVE(L-S6d) 확인용: 로그인 후 이 소속을 LEFT로 바꾸고 재발급·세션 조회 (docs/dba/changes/2026-12-03-d2-seed.md 4장 수동 SQL)',
  },
  // ── MOBILE: 학부모·학생 ──
  {
    loginId: 'parent_sky',
    name: '김부모',
    status: UserStatus.ACTIVE,
    email: 'parent_sky@example.com',
    phone: '01000000021',
    memberships: [byCode('sky', MemberRole.PARENT, 'sky', 25), byCode('sea', MemberRole.PARENT, 'sea', 10)],
    expected: { MOBILE: 'READY', WEB: 'NO_ACADEMY' },
    note: '2개 학원 학부모 — 기본 학원 = 먼저 합류한 하늘, 바다로 전환 가능',
  },
  {
    loginId: 'student_sky',
    name: '김학생',
    status: UserStatus.ACTIVE,
    birthDate: '2010-03-15',
    phone: '01000000031',
    memberships: [byCode('sky', MemberRole.STUDENT, 'sky', 25)],
    expected: { MOBILE: 'READY' },
    note: '만 14세 이상 학생',
  },
  {
    loginId: 'student_young',
    name: '김어린',
    status: UserStatus.ACTIVE,
    birthDate: '2016-07-01',
    memberships: [byCode('sky', MemberRole.STUDENT, 'sky', 25)],
    expected: { MOBILE: 'READY' },
    note: '만 14세 미만 + 동의 완료(user ACTIVE). 동의 기록 테이블은 1-4에서 생김 → 지금은 행 없음',
  },
  {
    loginId: 'student_consent',
    name: '김동의',
    status: UserStatus.PENDING_CONSENT,
    birthDate: '2017-09-09',
    memberships: [byCode('sky', MemberRole.STUDENT, 'sky', 5)],
    expected: { MOBILE: 'CONSENT_PENDING', WEB: 'NO_ACADEMY' },
    note: '보호자 동의 대기 (L-S5c). WEB은 1번 규칙을 건너뛰어 NO_ACADEMY',
  },
  {
    loginId: 'student_sea',
    name: '김바다',
    status: UserStatus.ACTIVE,
    birthDate: '2011-11-20',
    memberships: [byCode('sea', MemberRole.STUDENT, 'sea', 10)],
    expected: { MOBILE: 'READY' },
    note: '바다 가족 학생 (parent_sky의 두 번째 가족)',
  },
];

/** 로그인만으로는 만들 수 없어 수동 절차로 확인하는 state (docs/dba/changes/2026-12-03-d2-seed.md) */
export const SAMPLE_MANUAL_STATES: readonly SessionState[] = ['MEMBERSHIP_INACTIVE'];

/** 운영자 시드 기본값 (`db:seed`) */
export const ADMIN_DEFAULTS = {
  loginId: 'admin',
  name: '운영자',
  email: 'admin@example.com',
} as const;
