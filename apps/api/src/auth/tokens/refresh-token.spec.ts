import { createHash } from 'node:crypto';

import {
  generateRefreshToken,
  hashRefreshToken,
  isRefreshTokenFormat,
  REFRESH_TOKEN_HASH_LENGTH,
  REFRESH_TOKEN_LENGTH,
} from './refresh-token.js';

describe('refresh 토큰', () => {
  it('원문: base64url 43자, 디코드하면 32바이트(256비트), 매번 다르다', () => {
    const tokens = Array.from({ length: 200 }, () => generateRefreshToken());
    for (const token of tokens) {
      expect(token).toHaveLength(REFRESH_TOKEN_LENGTH);
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
      expect(isRefreshTokenFormat(token)).toBe(true);
    }
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it('해시: 원문의 SHA-256 소문자 hex 64자, 같은 원문 → 같은 해시', () => {
    const token = generateRefreshToken();
    const hash = hashRefreshToken(token);
    expect(hash).toHaveLength(REFRESH_TOKEN_HASH_LENGTH);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hashRefreshToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
  });

  it('정규형 마지막 글자 16개는 모두 통과한다', () => {
    for (const last of 'AEIMQUYcgkosw048') {
      const token = `${'a'.repeat(42)}${last}`;
      expect(isRefreshTokenFormat(token)).toBe(true);
      expect(Buffer.from(token, 'base64url').toString('base64url')).toBe(token);
    }
  });

  it.each([
    ['42자', 'a'.repeat(42)],
    ['44자', 'a'.repeat(44)],
    ['빈 문자열', ''],
    ['패딩 포함', `${'a'.repeat(42)}=`],
    ['표준 base64 문자 +', `${'a'.repeat(41)}+A`],
    ['표준 base64 문자 /', `${'a'.repeat(41)}/A`],
    ['공백', ` ${'a'.repeat(42)}`],
    ['비정규 마지막 글자(B)', `${'a'.repeat(42)}B`],
    ['비정규 마지막 글자(_)', `${'a'.repeat(42)}_`],
    ['한글', `${'a'.repeat(42)}가`],
    ['숫자', 123],
    ['null', null],
    ['undefined', undefined],
  ])('형식이 아니다: %s', (_name, value) => {
    expect(isRefreshTokenFormat(value)).toBe(false);
  });

  it('형식이 틀린 값은 해시하지 않는다 — 메시지에 값이 없다', () => {
    const bad = 'SECRET-LIKE-VALUE';
    expect(() => hashRefreshToken(bad)).toThrow(TypeError);
    try {
      hashRefreshToken(bad);
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(bad);
    }
  });
});
