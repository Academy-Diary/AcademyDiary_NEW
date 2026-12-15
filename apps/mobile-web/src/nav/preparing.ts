/**
 * 준비 중 자리 화면(L-D1, 개발 전용)으로 연결하는 곳 (00-layout 4장 L-D1).
 * 제목 줄의 {화면 이름}은 버튼·화면 이름, Phase는 그 기능을 만드는 단계.
 * 기능을 구현하면 이 표에서 지우고 실제 화면으로 바꾼다(qa: 출시 전 L-D1 잔존 검사).
 */
import { z } from 'zod';

/** 전체 화면 상태(/status)의 아직 없는 기능 버튼 → `/status?screen=<id>` 전체 화면 L-D1([뒤로]) */
export const preparingScreens = {
  logout: { name: '로그아웃', phase: 'Phase 1-1' },
  'other-academy': { name: '다른 학원 선택', phase: 'Phase 1-1' },
  'add-academy': { name: '가족 코드로 학원 추가', phase: 'Phase 1-4' },
} as const satisfies Record<string, { name: string; phase: string }>;

export type PreparingScreenId = keyof typeof preparingScreens;

export const PreparingScreenIdSchema = z.enum(
  Object.keys(preparingScreens) as [PreparingScreenId, ...PreparingScreenId[]],
);

/** 로그인 화면의 L-D1 (AU-M1 — 1-1 M2) */
export const LOGIN_PREPARING = { name: '로그인', phase: 'Phase 1-1' } as const;
