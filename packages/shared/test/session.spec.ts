import { describe, expect, it } from 'vitest';

import { SessionState } from '../src/api/common/index.js';

describe('SessionState', () => {
  it('00-common 7.6 표의 값과 우선순위 순서', () => {
    expect(Object.values(SessionState)).toEqual([
      'CONSENT_PENDING',
      'NO_ACADEMY',
      'ACADEMY_SUSPENDED',
      'ACADEMY_REJECTED',
      'ACADEMY_PENDING',
      'MEMBERSHIP_REJECTED',
      'MEMBERSHIP_PENDING',
      'READY',
    ]);
  });
});
