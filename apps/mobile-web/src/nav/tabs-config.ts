/**
 * 모바일 하단 탭 구성 — 00-layout 3.2 표의 **단일 기준**(학부모·학생 각 5개, 홈 탭 없음).
 * 첫 화면·준비 중 자리(L-D1)가 이 표를 본다. 경로 권한 검사(L-S4, C1-3)·셸 탭 바·대체 탭 바(C2·C3)도 이 표를 쓴다.
 * 🔧 0-5 C1-2: 경로는 첫 탭(출석)만 있다. 나머지 탭 경로는 C1-3.
 * 탭 키는 브리지 탭 키(00-layout 3.2 표)와 같다. 경로 이름은 frontend 임시 이름.
 */
import { MemberRole } from '@academy/shared';

export type TabKey = 'attendance' | 'grades' | 'bills' | 'quizzes' | 'notices' | 'consultations';

export type MobileRole = typeof MemberRole.PARENT | typeof MemberRole.STUDENT;

export interface TabConfig {
  key: TabKey;
  /** 경로 (TanStack Router `to`) */
  to: `/${TabKey}`;
  label: string;
  /** 준비 중 자리(L-D1) 문구의 Phase — 3.2 표 "근거" 열. 역할마다 다르면 역할별 */
  phase: string | Record<MobileRole, string>;
}

export const tabs: Record<TabKey, TabConfig> = {
  attendance: {
    key: 'attendance',
    to: '/attendance',
    label: '출석',
    phase: { PARENT: 'Phase 3-2', STUDENT: 'Phase 3-1' },
  },
  grades: { key: 'grades', to: '/grades', label: '성적', phase: 'Phase 4-6' },
  bills: { key: 'bills', to: '/bills', label: '학원비', phase: 'Phase 5-3' },
  quizzes: { key: 'quizzes', to: '/quizzes', label: '퀴즈', phase: 'Phase 4-4' },
  notices: { key: 'notices', to: '/notices', label: '공지', phase: 'Phase 6-1' },
  consultations: { key: 'consultations', to: '/consultations', label: '상담', phase: 'Phase 6-2' },
};

/** 역할별 탭 순서 (3.2 표) */
export const TAB_ORDER: Record<MobileRole, readonly TabKey[]> = {
  PARENT: ['attendance', 'grades', 'bills', 'notices', 'consultations'],
  STUDENT: ['attendance', 'quizzes', 'grades', 'notices', 'consultations'],
};

/** 첫 화면: 학부모·학생 모두 출석 (3.2, 01-auth 3장 판정 12) */
export const FIRST_TAB: TabKey = 'attendance';

export const ROLE_LABEL: Record<MemberRole, string> = {
  CHIEF: '원장',
  TEACHER: '강사',
  PARENT: '학부모',
  STUDENT: '학생',
};

export function isMobileRoleValue(role: MemberRole | null | undefined): role is MobileRole {
  return role === MemberRole.PARENT || role === MemberRole.STUDENT;
}

/** 이 탭을 쓰는 역할 (L-S4 "{역할}만 이용할 수 있는 메뉴예요") */
export function rolesForTab(key: TabKey): MobileRole[] {
  return (Object.keys(TAB_ORDER) as MobileRole[]).filter((role) => TAB_ORDER[role].includes(key));
}

export function tabPhase(key: TabKey, role: MobileRole): string {
  const phase = tabs[key].phase;
  return typeof phase === 'string' ? phase : phase[role];
}
