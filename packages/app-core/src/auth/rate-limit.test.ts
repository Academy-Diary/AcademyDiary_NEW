// 429 안내 문장 (01-auth 화면 7.2·2.5)
import { describe, expect, it } from 'vitest';

import { rateLimitMessage, rateLimitScreenDescription, retryAfterSentence } from './rate-limit.js';

describe('요청 제한 문장', () => {
  it.each([
    [null, '잠시 후 다시 시도해 주세요.'],
    [0, '잠시 후 다시 시도해 주세요.'],
    [30, '잠시 후 다시 시도해 주세요.'],
    [60, '잠시 후 다시 시도해 주세요.'],
    [61, '2분 뒤에 다시 시도해 주세요.'],
    [120, '2분 뒤에 다시 시도해 주세요.'],
    [900, '15분 뒤에 다시 시도해 주세요.'],
    [Number.NaN, '잠시 후 다시 시도해 주세요.'],
  ])('Retry-After %j초 → %s', (seconds, expected) => {
    expect(retryAfterSentence(seconds)).toBe(expected);
  });

  it('로그인·기본 첫 문장 + 둘째 문장', () => {
    expect(rateLimitMessage('login', 900)).toBe(
      '로그인 시도가 많아 잠시 막혔어요. 15분 뒤에 다시 시도해 주세요.',
    );
    expect(rateLimitMessage('default', null)).toBe(
      '요청이 많아 잠시 막혔어요. 잠시 후 다시 시도해 주세요.',
    );
  });

  it('2.5 요청 제한 화면 설명: 제목과 같아지면 "요청이 많아 잠시 막혔어요."만', () => {
    expect(rateLimitScreenDescription(30)).toBe('요청이 많아 잠시 막혔어요.');
    expect(rateLimitScreenDescription(null)).toBe('요청이 많아 잠시 막혔어요.');
    expect(rateLimitScreenDescription(900)).toBe('15분 뒤에 다시 시도해 주세요.');
  });
});
