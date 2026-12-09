import { SetMetadata } from '@nestjs/common';
import { SessionState } from '@academy/shared';

export const ALLOW_ACADEMY_STATES_KEY = 'auth:allow-academy-states';

/**
 * 허용할 수 있는 state — 소속 행이 있어야 생기는 것만. `NO_ACADEMY`·`MEMBERSHIP_INACTIVE`는 소속(memberId·역할)이 없어
 * 통과시킬 수 없고, `READY`는 원래 통과한다.
 */
export const ALLOWABLE_ACADEMY_STATES = [
  SessionState.CONSENT_PENDING,
  SessionState.ACADEMY_SUSPENDED,
  SessionState.ACADEMY_REJECTED,
  SessionState.ACADEMY_PENDING,
  SessionState.MEMBERSHIP_REJECTED,
  SessionState.MEMBERSHIP_PENDING,
] as const;
export type AllowableAcademyState = (typeof ALLOWABLE_ACADEMY_STATES)[number];

export function isAllowableAcademyState(value: unknown): value is AllowableAcademyState {
  return (ALLOWABLE_ACADEMY_STATES as readonly unknown[]).includes(value);
}

/**
 * `@AcademyRoles`와 함께 써서 지정한 state에서도 통과시킨다 (01-auth 4.2 — 1-3 재신청처럼 상태 화면에서 부르는 API, 목록은 00-common 8장).
 * 지정한 state의 조건만 면제한다: 그보다 뒤 순서의 다른 막힘(예: 학원 대기 + 소속 대기)은 그대로 403이고, 역할 확인도 그대로 한다.
 * `@AcademyRoles` 없이 쓰면 `AcademyGuard`가 설정 오류(500)를 낸다.
 * 타입을 우회한 값(`as never` 등)은 데코레이터를 평가할 때(모듈을 불러올 때) 오류로 막는다(QA A5 Y-1).
 */
export const AllowAcademyStates = (state: AllowableAcademyState, ...states: AllowableAcademyState[]) => {
  const all = [state, ...states];
  if (!all.every(isAllowableAcademyState)) {
    throw new Error(`@AllowAcademyStates: 허용할 수 없는 state가 있습니다 (가능: ${ALLOWABLE_ACADEMY_STATES.join(', ')})`);
  }
  return SetMetadata(ALLOW_ACADEMY_STATES_KEY, all);
};
