/**
 * 웹 메뉴 구성 — 00-layout 2.2 표·2.9 아이콘·2.4 레일 짧은 라벨의 **단일 기준**.
 * 사이드 내비·레일·서랍·경로 권한 검사(L-S4)·페이지 제목·준비 중 자리(L-D1)가 모두 이 표를 본다.
 * 경로 이름(`/members` 등)은 frontend 임시 이름 — 기능 설계에서 바뀔 수 있다(0-5 계획 3장).
 */
import { MemberRole } from '@academy/shared';
import {
  BadgeCheck,
  CalendarCheck,
  ChartColumn,
  DoorOpen,
  ListChecks,
  Megaphone,
  MessageCircle,
  Presentation,
  Receipt,
  School,
  Send,
  Settings,
  Tags,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export type AcademyMenuId =
  | 'members'
  | 'all-classrooms'
  | 'checkins'
  | 'attendance'
  | 'classrooms'
  | 'quizzes'
  | 'grades'
  | 'bills'
  | 'payments'
  | 'fees'
  | 'notices'
  | 'consultations'
  | 'settings';

export type AdminMenuId = 'academies' | 'notifications';

export interface MenuItemConfig<Id extends string = string> {
  id: Id;
  /** 경로 (TanStack Router `to`) */
  to: string;
  /** 메뉴 이름 = 페이지 제목. 역할마다 다르면 함수 */
  label: string | ((role: MemberRole) => string);
  /** 레일(768~1023) 짧은 라벨 (2.9) */
  railLabel: string | ((role: MemberRole) => string);
  icon: LucideIcon;
  /** 이 메뉴를 쓸 수 있는 역할 (원장 ⊃ 강사 — "내 수업" 화면은 강사와 같은 경로) */
  roles: readonly MemberRole[];
  /** 준비 중 자리(L-D1) 문구의 Phase (근거 기능 번호 — 2.2 표) */
  phase: string;
  /** 원장 학원 설정에서 등원 출석을 켰을 때만 메뉴에 보임 (2.2 "등원 기록") */
  requiresCheckinEnabled?: boolean;
}

const CHIEF_ONLY = [MemberRole.CHIEF] as const;
const CHIEF_AND_TEACHER = [MemberRole.CHIEF, MemberRole.TEACHER] as const;

const classroomsLabel = (role: MemberRole) => (role === MemberRole.CHIEF ? '내 강의실' : '강의실');

export const academyMenu: Record<AcademyMenuId, MenuItemConfig<AcademyMenuId>> = {
  members: {
    id: 'members',
    to: '/members',
    label: '구성원',
    railLabel: '구성원',
    icon: Users,
    roles: CHIEF_ONLY,
    phase: 'Phase 1-4',
  },
  'all-classrooms': {
    id: 'all-classrooms',
    to: '/all-classrooms',
    label: '전체 강의실',
    railLabel: '전체',
    icon: School,
    roles: CHIEF_ONLY,
    phase: 'Phase 2-1',
  },
  checkins: {
    id: 'checkins',
    to: '/checkins',
    label: '등원 기록',
    railLabel: '등원',
    icon: DoorOpen,
    roles: CHIEF_ONLY,
    phase: 'Phase 3-3',
    requiresCheckinEnabled: true,
  },
  attendance: {
    id: 'attendance',
    to: '/attendance',
    label: '출석',
    railLabel: '출석',
    icon: CalendarCheck,
    roles: CHIEF_AND_TEACHER,
    phase: 'Phase 3-2',
  },
  classrooms: {
    id: 'classrooms',
    to: '/classrooms',
    label: classroomsLabel,
    railLabel: classroomsLabel,
    icon: Presentation,
    roles: CHIEF_AND_TEACHER,
    phase: 'Phase 2-1',
  },
  quizzes: {
    id: 'quizzes',
    to: '/quizzes',
    label: '퀴즈',
    railLabel: '퀴즈',
    icon: ListChecks,
    roles: CHIEF_AND_TEACHER,
    phase: 'Phase 4-2',
  },
  grades: {
    id: 'grades',
    to: '/grades',
    label: '성적',
    railLabel: '성적',
    icon: ChartColumn,
    roles: CHIEF_AND_TEACHER,
    phase: 'Phase 4-5',
  },
  bills: {
    id: 'bills',
    to: '/bills',
    label: '청구서',
    railLabel: '청구서',
    icon: Receipt,
    roles: CHIEF_ONLY,
    phase: 'Phase 5-2',
  },
  payments: {
    id: 'payments',
    to: '/payments',
    label: '납부 내역',
    railLabel: '납부',
    icon: Wallet,
    roles: CHIEF_ONLY,
    phase: 'Phase 5-4',
  },
  fees: {
    id: 'fees',
    to: '/fees',
    label: '수강료·패키지',
    railLabel: '수강료',
    icon: Tags,
    roles: CHIEF_ONLY,
    phase: 'Phase 5-1',
  },
  notices: {
    id: 'notices',
    to: '/notices',
    label: '공지',
    railLabel: '공지',
    icon: Megaphone,
    roles: CHIEF_AND_TEACHER,
    phase: 'Phase 6-1',
  },
  consultations: {
    id: 'consultations',
    to: '/consultations',
    label: '상담',
    railLabel: '상담',
    icon: MessageCircle,
    roles: CHIEF_AND_TEACHER,
    phase: 'Phase 6-2',
  },
  settings: {
    id: 'settings',
    to: '/settings',
    label: '학원 설정',
    railLabel: '설정',
    icon: Settings,
    roles: CHIEF_ONLY,
    phase: 'Phase 1-3',
  },
};

export interface MenuGroup<Id extends string = string> {
  /** 그룹 제목 (12px 600). 하단 고정 영역은 제목 없음 */
  title: string | null;
  items: readonly Id[];
}

export interface RoleMenu {
  groups: readonly MenuGroup<AcademyMenuId>[];
  /** 사이드 내비 맨 아래 고정 (원장 "학원 설정") */
  footer: readonly AcademyMenuId[];
}

/** 역할별 메뉴 순서 (2.2 표 그대로). 원장 "내 수업" 그룹 = 강사 메뉴와 같은 화면·같은 순서 */
export type WebMemberRole = typeof MemberRole.CHIEF | typeof MemberRole.TEACHER;

export const roleMenus: Record<WebMemberRole, RoleMenu> = {
  CHIEF: {
    groups: [
      { title: '학원 운영', items: ['members', 'all-classrooms', 'checkins'] },
      { title: '내 수업', items: ['attendance', 'classrooms', 'quizzes', 'grades'] },
      { title: '학원비', items: ['bills', 'payments', 'fees'] },
      { title: '소통', items: ['notices', 'consultations'] },
    ],
    footer: ['settings'],
  },
  TEACHER: {
    groups: [
      { title: '수업', items: ['attendance', 'classrooms'] },
      { title: '학습', items: ['quizzes', 'grades'] },
      { title: '소통', items: ['notices', 'consultations'] },
    ],
    footer: [],
  },
};

export const adminMenu: Record<AdminMenuId, MenuItemConfig<AdminMenuId>> = {
  academies: {
    id: 'academies',
    to: '/admin/academies',
    label: '학원 승인',
    railLabel: '승인',
    icon: BadgeCheck,
    roles: [],
    phase: 'Phase 1-3',
  },
  notifications: {
    id: 'notifications',
    to: '/admin/notifications',
    label: '알림 발송',
    railLabel: '알림 발송',
    icon: Send,
    roles: [],
    phase: 'Phase 1-2',
  },
};

export const adminMenuOrder: readonly AdminMenuId[] = ['academies', 'notifications'];

/** 로그인 후 첫 화면 (2.2 Q-W3): 원장 = 구성원, 강사 = 출석, 운영자 = 학원 승인 */
export const FIRST_PAGE = {
  CHIEF: '/members',
  TEACHER: '/attendance',
  ADMIN: '/admin/academies',
} as const;

export function resolveLabel(value: MenuItemConfig['label'], role: MemberRole): string {
  return typeof value === 'function' ? value(role) : value;
}

/** 메뉴 노출 조건: 역할 + (등원 기록) 등원 출석 사용 여부. 권한 없는 메뉴는 숨긴다(비활성으로 보이지 않음 — 2.2) */
export function visibleItems(
  role: WebMemberRole,
  ids: readonly AcademyMenuId[],
  options: { checkinEnabled: boolean },
): MenuItemConfig<AcademyMenuId>[] {
  return ids
    .map((id) => academyMenu[id])
    .filter((item) => item.roles.includes(role))
    .filter((item) => !item.requiresCheckinEnabled || options.checkinEnabled);
}

export const ROLE_LABEL: Record<MemberRole, string> = {
  CHIEF: '원장',
  TEACHER: '강사',
  PARENT: '학부모',
  STUDENT: '학생',
};
