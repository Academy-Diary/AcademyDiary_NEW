/**
 * refresh 토큰 원문 생성·형식 검사·해시 (01-auth 2.2·3.2-3, 00-common 7.1·7.4, DBA 3.8).
 *
 * - 원문: `crypto.randomBytes(32)`(256비트)의 base64url = **43자**(패딩 없음). 불투명 값이라 추측 대상이 아니다.
 * - DB(`refresh_token.token_hash`, 64자)에는 원문의 **SHA-256 hex**만 저장한다. 원문은 응답 본문(BODY)·쿠키(COOKIE)로만 나간다.
 * - 형식이 틀린 값은 DB를 조회하지 않고 401 `AUTH_REFRESH_INVALID`(재발급 3.2-3) — 그 판정을 `isRefreshTokenFormat()`이 한다.
 * - 오류 메시지·로그에 원문·해시를 넣지 않는다.
 */
import { createHash, randomBytes } from 'node:crypto';

export const REFRESH_TOKEN_BYTES = 32;
/** base64url(32바이트) 길이 */
export const REFRESH_TOKEN_LENGTH = 43;
/** SHA-256 hex 길이 (`ck_refresh_token_hash_len`) */
export const REFRESH_TOKEN_HASH_LENGTH = 64;

/**
 * base64url 43자 + 정규형. 32바이트 = 256비트라 마지막 글자는 4비트만 쓰고 아래 2비트가 0이다(`A E I M Q U Y c g k o s w 0 4 8`).
 * 그 밖의 마지막 글자는 우리가 만들 수 없는 값(같은 바이트의 다른 표기)이므로 DB 조회 없이 거부한다.
 */
const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

/** 새 refresh 토큰 원문 (로그인·회전마다) */
export function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

/** 우리가 발급할 수 있는 모양인지 (재발급·로그아웃의 본문·쿠키 값 검사). 아니면 DB를 조회하지 않는다 */
export function isRefreshTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && REFRESH_TOKEN_PATTERN.test(value);
}

/** DB 저장·조회용 SHA-256 hex (소문자 64자). 형식이 틀린 값은 받지 않는다(호출 전에 `isRefreshTokenFormat`) */
export function hashRefreshToken(token: string): string {
  if (!isRefreshTokenFormat(token)) {
    throw new TypeError('refresh 토큰 형식이 올바르지 않습니다');
  }
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
