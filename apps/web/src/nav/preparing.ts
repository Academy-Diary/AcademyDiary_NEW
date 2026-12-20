/**
 * 준비 중 자리 화면(L-D1, 개발 전용)으로 연결하는 버튼·메뉴 항목 (00-layout 4장 L-D1).
 * 제목 줄의 {화면 이름}은 버튼 이름, Phase는 그 기능을 만드는 단계(0-5 계획 1.2).
 * 기능을 구현하면 이 표에서 지우고 실제 화면으로 바꾼다(qa: 출시 전 L-D1 잔존 검사).
 */
import { z } from 'zod';

export const preparingScreens = {
  profile: { name: '내 정보', phase: 'Phase 1-6' },
  password: { name: '비밀번호 변경', phase: 'Phase 1-1' },
  logout: { name: '로그아웃', phase: 'Phase 1-1' },
  // 상태 화면 버튼 [학원 키 입력]과 학원 전환 메뉴 "학원 키 입력"은 같은 동작·같은 이름(00-layout 2.3, design-system 9.2)
  'join-academy': { name: '학원 키 입력', phase: 'Phase 1-5' },
  'other-academy': { name: '다른 학원 선택', phase: 'Phase 1-1' },
  reapply: { name: '정보 수정', phase: 'Phase 1-3' },
  start: { name: '시작하기', phase: 'Phase 1-3' },
} as const satisfies Record<string, { name: string; phase: string }>;

export type PreparingScreenId = keyof typeof preparingScreens;

export const PreparingScreenIdSchema = z.enum(
  Object.keys(preparingScreens) as [PreparingScreenId, ...PreparingScreenId[]],
);

/** 알림 패널·로그인 화면의 L-D1 */
export const NOTIFICATIONS_PREPARING = { name: '알림', phase: 'Phase 1-2' } as const;
export const LOGIN_PREPARING = { name: '로그인', phase: 'Phase 1-1' } as const;
