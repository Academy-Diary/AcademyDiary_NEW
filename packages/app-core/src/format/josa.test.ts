// 조사 함수 (01-auth 10.3 F-5)
import { describe, expect, it } from 'vitest';

import { withDirectionParticle, withObjectParticle, withTopicParticle } from './josa.js';

describe('조사', () => {
  it('은(는): 받침 있음 → 은, 없음 → 는', () => {
    expect(withTopicParticle('다온수학학원')).toBe('다온수학학원은');
    expect(withTopicParticle('별빛교실')).toBe('별빛교실은');
    expect(withTopicParticle('한빛아카데미')).toBe('한빛아카데미는');
  });

  it('을(를): 받침 있음 → 을, 없음 → 를', () => {
    expect(withObjectParticle('다온수학학원')).toBe('다온수학학원을');
    expect(withObjectParticle('새싹스쿨')).toBe('새싹스쿨을');
    expect(withObjectParticle('한빛아카데미')).toBe('한빛아카데미를');
  });

  it('(으)로: 받침 없음·ㄹ 받침 → 로, 그 밖 받침 → 으로', () => {
    expect(withDirectionParticle('한빛아카데미')).toBe('한빛아카데미로');
    expect(withDirectionParticle('별빛교실')).toBe('별빛교실로');
    expect(withDirectionParticle('새싹스쿨')).toBe('새싹스쿨로');
    expect(withDirectionParticle('다온수학학원')).toBe('다온수학학원으로');
    expect(withDirectionParticle('수학방')).toBe('수학방으로');
  });

  it('마지막 글자가 한글이 아니면 두 형태를 함께 쓴다', () => {
    expect(withTopicParticle('ABC')).toBe('ABC은(는)');
    expect(withObjectParticle('수학123')).toBe('수학123을(를)');
    expect(withDirectionParticle('Math Lab')).toBe('Math Lab(으)로');
    expect(withDirectionParticle('수학학원 😀')).toBe('수학학원 😀(으)로');
    expect(withDirectionParticle('ㄱ')).toBe('ㄱ(으)로');
  });

  it('빈 값·공백만 → 조사만, 끝 공백은 무시하고 판단(원문은 그대로)', () => {
    expect(withObjectParticle('')).toBe('을(를)');
    expect(withTopicParticle('   ')).toBe('   은(는)');
    expect(withDirectionParticle('다온 ')).toBe('다온 으로');
  });
});
