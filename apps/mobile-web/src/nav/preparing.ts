/**
 * 준비 중 자리 화면(L-D1, 개발 전용)으로 연결하는 곳 (00-layout 4장 L-D1).
 * 제목 줄의 {화면 이름}은 버튼·화면 이름, Phase는 그 기능을 만드는 단계.
 * 기능을 구현하면 이 표에서 지우고 실제 화면으로 바꾼다(qa: 출시 전 L-D1 잔존 검사).
 */

/** 로그인 화면의 L-D1 (AU-M1 — 1-1 M2) */
export const LOGIN_PREPARING = { name: '로그인', phase: 'Phase 1-1' } as const;

/**
 * 🔧 임시(0-5 C1-2): 학원 단위로 막힌 전체 화면 상태(/status — L-S5c·L-S6c·L-S6d·L-S9)는 C1-4에서 그린다.
 * 그 전까지 /status는 이 자리 화면만 보인다. C1-4에서 지운다.
 */
export const STATUS_PREPARING = { name: '학원 상태 안내', phase: 'Phase 0-5' } as const;
