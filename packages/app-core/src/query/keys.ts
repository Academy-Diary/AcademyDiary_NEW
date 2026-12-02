/**
 * 쿼리 키 팩토리 (frontend-stack 3.3 "학원 경계").
 * - 학원 데이터 키는 반드시 `queryKeys.academy(academyId)`로 시작한다 → 학원 전환·로그아웃 때 `queryClient.clear()`.
 * - 세션은 학원과 무관한 키 하나.
 * 기능별 키는 기능 구현 때 여기에 추가한다(예: `[...queryKeys.academy(id), 'members', query]`).
 */
export const queryKeys = {
  /** `GET /auth/session` (00-common 7.6) */
  session: () => ['session'] as const,
  /** 학원 범위 데이터의 공통 접두사 */
  academy: (academyId: number) => ['academy', academyId] as const,
};
