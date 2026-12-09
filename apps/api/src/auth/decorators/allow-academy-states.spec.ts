import { SessionState } from '@academy/shared';

import { ALLOW_ACADEMY_STATES_KEY, ALLOWABLE_ACADEMY_STATES, AllowAcademyStates, isAllowableAcademyState } from './allow-academy-states.js';

describe('@AllowAcademyStates', () => {
  it('허용 가능한 state = SessionState에서 NO_ACADEMY·MEMBERSHIP_INACTIVE·READY만 뺀 것', () => {
    expect(Object.values(SessionState).filter((state) => !isAllowableAcademyState(state))).toEqual([
      SessionState.NO_ACADEMY,
      SessionState.MEMBERSHIP_INACTIVE,
      SessionState.READY,
    ]);
  });

  it('허용 가능한 값은 메타데이터로 남긴다', () => {
    class Routes {
      @AllowAcademyStates(...ALLOWABLE_ACADEMY_STATES)
      route() {}
    }
    const handler = (Routes.prototype as unknown as Record<string, object>)['route']!;
    expect(Reflect.getMetadata(ALLOW_ACADEMY_STATES_KEY, handler)).toEqual([...ALLOWABLE_ACADEMY_STATES]);
  });

  it('타입을 우회한 값은 데코레이터를 평가할 때(모듈을 불러올 때) 오류 (QA Y-1)', () => {
    for (const bad of [SessionState.READY, SessionState.NO_ACADEMY, SessionState.MEMBERSHIP_INACTIVE, 'UNKNOWN']) {
      expect(() => AllowAcademyStates(bad as never)).toThrow(/허용할 수 없는 state/);
      expect(() => AllowAcademyStates(SessionState.ACADEMY_PENDING, bad as never)).toThrow(/허용할 수 없는 state/);
    }
  });
});
