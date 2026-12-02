import { describe, expect, it } from 'vitest';

import { withObjectParticle, withTopicParticle } from './josa.ts';

describe('조사', () => {
  it('받침 있음/없음/한글 아님', () => {
    expect(withObjectParticle('다온수학학원')).toBe('다온수학학원을');
    expect(withObjectParticle('별빛영어교실')).toBe('별빛영어교실을');
    expect(withObjectParticle('새싹스쿨')).toBe('새싹스쿨을');
    expect(withObjectParticle('한빛아카데미')).toBe('한빛아카데미를');
    expect(withTopicParticle('다온수학학원')).toBe('다온수학학원은');
    expect(withTopicParticle('한빛아카데미')).toBe('한빛아카데미는');
    expect(withTopicParticle('ABC')).toBe('ABC은(는)');
    expect(withObjectParticle('')).toBe('을(를)');
  });
});
