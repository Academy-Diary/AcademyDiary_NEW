import { inspect } from 'node:util';

import { ErrorCode } from '@academy/shared';
import { base64url, SignJWT, UnsecuredJWT } from 'jose';

import { AppException } from '../../common/errors/app-exception.js';
import type { AppConfig } from '../../config/app-config.js';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  type AccessTokenClaims,
  AccessTokenService,
} from './access-token.service.js';

const SECRET = 'unit-test-jwt-access-secret-0123456789abcdef';
const OTHER_SECRET = 'other-unit-test-jwt-secret-0123456789abcdef';
const TTL = 900;
const NOW = new Date('2026-12-03T09:30:00.400Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const CLAIMS: AccessTokenClaims = { userId: 12, sessionId: 8410, academyId: 3 };

function config(secret = SECRET): AppConfig {
  return { auth: { jwtAccessSecret: secret, accessTokenTtlSeconds: TTL } } as unknown as AppConfig;
}

const at = (secondsFromNow: number) => new Date(NOW.getTime() + secondsFromNow * 1000);

/** 직접 서명한 토큰 — 기본값은 서비스가 발급하는 모양과 같고, 일부만 바꿔 실패 경로를 만든다 */
async function sign(
  payload: Record<string, unknown> = {},
  options: { secret?: string; omit?: string[]; header?: Record<string, unknown> } = {},
): Promise<string> {
  const body: Record<string, unknown> = {
    sub: '12',
    sid: '8410',
    aid: 3,
    typ: 'access',
    iss: ACCESS_TOKEN_ISSUER,
    aud: ACCESS_TOKEN_AUDIENCE,
    iat: NOW_SECONDS,
    exp: NOW_SECONDS + TTL,
    ...payload,
  };
  for (const key of options.omit ?? []) delete body[key];
  return new SignJWT(body)
    .setProtectedHeader({ alg: 'HS256', ...options.header })
    .sign(new TextEncoder().encode(options.secret ?? SECRET));
}

async function expectCode(promise: Promise<unknown>, code: ErrorCode): Promise<void> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(AppException);
  expect((error as AppException).code).toBe(code);
}

describe('AccessTokenService', () => {
  const service = new AccessTokenService(config());

  describe('issue', () => {
    it('payload: sub·sid 문자열, aid, typ·iss·aud, iat = now(초 내림), exp = iat + TTL (01-auth 2.2)', async () => {
      const { token, expiresAt } = await service.issue(CLAIMS, NOW);
      const [header, payload] = token.split('.').slice(0, 2).map((part) => JSON.parse(new TextDecoder().decode(base64url.decode(part))));
      expect(header).toEqual({ alg: 'HS256' });
      expect(payload).toEqual({
        sub: '12',
        sid: '8410',
        aid: 3,
        typ: 'access',
        iss: 'academy-diary',
        aud: 'academy-diary-api',
        iat: NOW_SECONDS,
        exp: NOW_SECONDS + TTL,
      });
      expect(expiresAt.toISOString()).toBe('2026-12-03T09:45:00.000Z');
    });

    it('aid null도 발급하고 검증하면 그대로 돌아온다', async () => {
      const { token } = await service.issue({ ...CLAIMS, academyId: null }, NOW);
      await expect(service.verify(token, NOW)).resolves.toEqual({ ...CLAIMS, academyId: null });
    });

    it.each([
      ['userId 0', { userId: 0 }],
      ['sessionId 소수', { sessionId: 1.5 }],
      ['academyId 음수', { academyId: -1 }],
      ['userId 안전 정수 초과', { userId: Number.MAX_SAFE_INTEGER + 1 }],
    ])('잘못된 클레임은 발급하지 않는다: %s', async (_name, patch) => {
      await expect(service.issue({ ...CLAIMS, ...patch }, NOW)).rejects.toThrow(RangeError);
    });
  });

  describe('verify', () => {
    it('발급한 토큰 → 클레임', async () => {
      const { token } = await service.issue(CLAIMS, NOW);
      await expect(service.verify(token, at(TTL - 1))).resolves.toEqual(CLAIMS);
    });

    it('시계 허용 오차 0초: exp와 같은 초부터 만료 → AUTH_TOKEN_EXPIRED', async () => {
      const { token } = await service.issue(CLAIMS, NOW);
      await expectCode(service.verify(token, new Date((NOW_SECONDS + TTL) * 1000)), ErrorCode.AUTH_TOKEN_EXPIRED);
    });

    it('다른 비밀키로 서명 → AUTH_TOKEN_INVALID', async () => {
      await expectCode(service.verify(await sign({}, { secret: OTHER_SECRET }), NOW), ErrorCode.AUTH_TOKEN_INVALID);
      const other = new AccessTokenService(config(OTHER_SECRET));
      const { token } = await other.issue(CLAIMS, NOW);
      await expectCode(service.verify(token, NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it('alg: none(서명 없는 토큰) → AUTH_TOKEN_INVALID', async () => {
      const unsecured = new UnsecuredJWT({ sub: '12', sid: '8410', aid: 3, typ: 'access' })
        .setIssuer(ACCESS_TOKEN_ISSUER)
        .setAudience(ACCESS_TOKEN_AUDIENCE)
        .setIssuedAt(NOW_SECONDS)
        .setExpirationTime(NOW_SECONDS + TTL)
        .encode();
      await expectCode(service.verify(unsecured, NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it('HS256이 아닌 알고리즘(HS512, 같은 키) → AUTH_TOKEN_INVALID', async () => {
      await expectCode(service.verify(await sign({}, { header: { alg: 'HS512' } }), NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it('서명 변조(payload 바꿔치기) → AUTH_TOKEN_INVALID', async () => {
      const [header, , signature] = (await sign()).split('.');
      const forged = base64url.encode(JSON.stringify({ sub: '1', sid: '8410', aid: 3, typ: 'access' }));
      await expectCode(service.verify(`${header}.${forged}.${signature}`, NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it.each([
      ['typ 불일치', { typ: 'refresh' }],
      ['iss 불일치', { iss: 'someone-else' }],
      ['aud 불일치', { aud: 'other-api' }],
      ['aud 배열', { aud: [ACCESS_TOKEN_AUDIENCE] }],
      ['sub 숫자', { sub: 12 }],
      ['sub 앞자리 0', { sub: '012' }],
      ['sub 0', { sub: '0' }],
      ['sub 안전 정수 초과', { sub: '9007199254740993' }],
      ['sid 음수 문자열', { sid: '-1' }],
      ['sid 숫자', { sid: 8410 }],
      ['aid 문자열', { aid: '3' }],
      ['aid 0', { aid: 0 }],
      ['aid 소수', { aid: 1.5 }],
      ['iat 문자열', { iat: String(NOW_SECONDS) }],
      ['iat 소수', { iat: NOW_SECONDS + 0.5 }],
      ['exp 소수', { exp: NOW_SECONDS + TTL + 0.5 }],
      ['iat = exp', { iat: NOW_SECONDS + TTL }],
      ['iat > exp', { iat: NOW_SECONDS + TTL + 1 }],
      ['nbf 미래', { nbf: NOW_SECONDS + 60 }],
    ])('클레임 오류 → AUTH_TOKEN_INVALID: %s', async (_name, payload) => {
      await expectCode(service.verify(await sign(payload), NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it.each(['sub', 'sid', 'aid', 'typ', 'iss', 'aud', 'iat', 'exp'])('클레임 누락 → AUTH_TOKEN_INVALID: %s', async (claim) => {
      await expectCode(service.verify(await sign({}, { omit: [claim] }), NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it.each([
      ['빈 문자열', ''],
      ['점 두 개 아님', 'abc.def'],
      ['JSON 아님', 'a.b.c'],
      ['문자열 아님', 123 as unknown as string],
    ])('형식 오류 → AUTH_TOKEN_INVALID: %s', async (_name, token) => {
      await expectCode(service.verify(token, NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it('만료됐고 클레임도 틀리면 AUTH_TOKEN_INVALID (형식이 맞는 우리 토큰만 "만료")', async () => {
      const token = await sign({ typ: 'refresh', exp: NOW_SECONDS - 1 });
      await expectCode(service.verify(token, NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });

    it('만료됐고 다른 키로 서명 → AUTH_TOKEN_INVALID (서명이 먼저)', async () => {
      const token = await sign({ exp: NOW_SECONDS - 1 }, { secret: OTHER_SECRET });
      await expectCode(service.verify(token, NOW), ErrorCode.AUTH_TOKEN_INVALID);
    });
  });

  describe('verifyAllowExpired (로그아웃 01-auth 3.5-1 ③)', () => {
    it('만료된 토큰도 클레임을 돌려준다', async () => {
      const { token } = await service.issue(CLAIMS, NOW);
      await expect(service.verifyAllowExpired(token, at(TTL * 100))).resolves.toEqual(CLAIMS);
    });

    it('유효한 토큰 → 클레임', async () => {
      const { token } = await service.issue(CLAIMS, NOW);
      await expect(service.verifyAllowExpired(token, NOW)).resolves.toEqual(CLAIMS);
    });

    it.each([
      ['다른 키', () => sign({ exp: NOW_SECONDS - 1 }, { secret: OTHER_SECRET })],
      ['typ 불일치(만료)', () => sign({ typ: 'refresh', exp: NOW_SECONDS - 1 })],
      ['iss 불일치(만료)', () => sign({ iss: 'x', exp: NOW_SECONDS - 1 })],
      ['aud 불일치(만료)', () => sign({ aud: 'x', exp: NOW_SECONDS - 1 })],
      ['sid 누락(만료)', () => sign({ exp: NOW_SECONDS - 1 }, { omit: ['sid'] })],
      ['alg HS512', () => sign({}, { header: { alg: 'HS512' } })],
      ['형식 오류', () => Promise.resolve('not-a-jwt')],
    ])('서명·iss·aud·typ·클레임이 틀리면 null: %s', async (_name, make) => {
      await expect(service.verifyAllowExpired(await make(), NOW)).resolves.toBeNull();
    });
  });

  it('비밀키·설정 객체를 보관하지 않는다 — inspect·JSON에 비밀키가 없다 (QA A2 I-3)', () => {
    const shown = inspect(service, { showHidden: true, depth: 10 }) + JSON.stringify(service);
    expect(shown).not.toContain(SECRET);
    // 키 바이트 배열(Uint8Array 원소 목록)도 나오지 않는다
    expect(shown).not.toContain('Uint8Array');
    expect(shown).not.toContain(Array.from(new TextEncoder().encode(SECRET).slice(0, 4)).join(', '));
    expect(Object.values(service)).toEqual([]);
  });
});
