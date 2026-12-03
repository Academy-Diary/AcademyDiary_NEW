import { describe, expect, it } from 'vitest';

import {
  LOGIN_ID_INPUT_MAX_LENGTH,
  LoginRequestSchema,
  LoginResponseSchema,
  LogoutRequestSchema,
  PASSWORD_INPUT_MAX_LENGTH,
  RefreshRequestSchema,
  RefreshResponseSchema,
  SwitchAcademyRequestSchema,
  SwitchAcademyResponseSchema,
} from '../src/api/auth/index.js';
import * as shared from '../src/index.js';
import { sessionExample } from './fixtures/session.js';

const ACCESS = { accessToken: 'eyJhbGciOiJIUzI1NiJ9.e30.sig', accessTokenExpiresAt: '2026-12-03T09:45:00.000Z' };
const COOKIE = { refreshTransport: 'COOKIE', refreshToken: null, refreshTokenExpiresAt: null };
const BODY = {
  refreshTransport: 'BODY',
  refreshToken: 'q3ZrAbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_A',
  refreshTokenExpiresAt: '2027-02-01T09:45:00.000Z',
};

describe('진입점', () => {
  it('인증 스키마를 패키지 루트에서 내보내고, 내부 모듈 값은 내보내지 않는다', () => {
    expect(shared.LoginRequestSchema).toBe(LoginRequestSchema);
    expect(shared.RefreshResponseSchema).toBe(RefreshResponseSchema);
    expect(shared.SessionResponseSchema).toBeDefined();
    expect(shared.loginIdSchema).toBeDefined();
    expect(shared).not.toHaveProperty('EntityId');
    expect(shared).not.toHaveProperty('accessTokenFields');
  });
});

describe('LoginRequestSchema (01-auth 3.1)', () => {
  const valid = { loginId: 'daon_chief', password: 'secret1234', product: 'WEB', refreshTransport: 'COOKIE' };

  it('loginId는 trim 후 소문자로 바꾼다', () => {
    expect(LoginRequestSchema.parse({ ...valid, loginId: '  Daon_Chief \t' }).loginId).toBe('daon_chief');
  });

  it('password는 trim하지 않는다', () => {
    expect(LoginRequestSchema.parse({ ...valid, password: ' pw ' }).password).toBe(' pw ');
  });

  it.each(['한글아이디', 'ab', 'a b', '1abc', 'x'.repeat(30), 'Ａｂｃｄ'])(
    '형식(허용 문자·4~20자)은 검사하지 않는다: %s',
    (loginId) => {
      expect(LoginRequestSchema.safeParse({ ...valid, loginId }).success).toBe(true);
    },
  );

  it('비밀번호 규칙은 검사하지 않는다 (짧음·숫자 없음·한글)', () => {
    for (const password of ['a', 'abcdefgh', '비밀번호']) {
      expect(LoginRequestSchema.safeParse({ ...valid, password }).success).toBe(true);
    }
  });

  it.each([
    ['loginId', undefined, '아이디를 입력해 주세요'],
    ['loginId', '', '아이디를 입력해 주세요'],
    ['loginId', '   ', '아이디를 입력해 주세요'],
    ['password', undefined, '비밀번호를 입력해 주세요'],
    ['password', '', '비밀번호를 입력해 주세요'],
    ['loginId', null, '아이디를 입력해 주세요'],
    ['password', 12345678, '비밀번호를 입력해 주세요'],
  ])('%s = %j → 필수 문구', (field, value, message) => {
    const result = LoginRequestSchema.safeParse({ ...valid, [field]: value });
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]).toMatchObject({ path: [field], message });
  });

  it('최대 길이: loginId trim 후 30자, password 128자', () => {
    expect(LoginRequestSchema.safeParse({ ...valid, loginId: ` ${'a'.repeat(30)} ` }).success).toBe(true);
    expect(LoginRequestSchema.safeParse({ ...valid, password: 'p'.repeat(128) }).success).toBe(true);
    const longId = LoginRequestSchema.safeParse({ ...valid, loginId: 'a'.repeat(31) });
    expect(longId.error?.issues[0]).toMatchObject({ code: 'too_big', path: ['loginId'] });
    const longPw = LoginRequestSchema.safeParse({ ...valid, password: 'p'.repeat(129) });
    expect(longPw.error?.issues[0]).toMatchObject({ code: 'too_big', path: ['password'] });
    // 길이 초과 문구 (사용자 결정 S-1) — 필수 문구가 아니다
    expect(longId.error?.issues[0]?.message).toBe('아이디는 30자 이하로 입력해 주세요');
    expect(longPw.error?.issues[0]?.message).toBe('비밀번호는 128자 이하로 입력해 주세요');
    expect(LOGIN_ID_INPUT_MAX_LENGTH).toBe(30);
    expect(PASSWORD_INPUT_MAX_LENGTH).toBe(128);
  });

  it.each([
    ['product', 'APP'],
    ['product', 'web'],
    ['refreshTransport', 'HEADER'],
    ['refreshTransport', undefined],
  ])('%s = %j → 거부', (field, value) => {
    const result = LoginRequestSchema.safeParse({ ...valid, [field]: value });
    expect(result.error?.issues[0]?.path).toEqual([field]);
  });
});

describe('LoginResponseSchema — refreshTransport 판별 유니온 (☑️Q4)', () => {
  it.each([
    ['COOKIE', COOKIE],
    ['BODY', BODY],
  ])('%s 응답을 통과시킨다', (_name, refresh) => {
    const body = { ...ACCESS, ...refresh, session: sessionExample() };
    expect(LoginResponseSchema.parse(body)).toEqual(body);
  });

  it('COOKIE 응답에 refresh 토큰이 들어 있으면 거부한다 (직렬화 500 → 본문에 실리지 않음)', () => {
    const leaked = { ...ACCESS, ...COOKIE, refreshToken: BODY.refreshToken, session: sessionExample() };
    expect(LoginResponseSchema.safeParse(leaked).success).toBe(false);
    const leakedExpiry = { ...ACCESS, ...COOKIE, refreshTokenExpiresAt: BODY.refreshTokenExpiresAt, session: sessionExample() };
    expect(LoginResponseSchema.safeParse(leakedExpiry).success).toBe(false);
  });

  it('COOKIE 응답도 refresh 필드를 생략할 수 없다 (null로 줘야 함)', () => {
    const { refreshToken: _t, refreshTokenExpiresAt: _e, ...rest } = { ...ACCESS, ...COOKIE, session: sessionExample() };
    expect(LoginResponseSchema.safeParse(rest).success).toBe(false);
  });

  it('BODY 응답의 refreshTokenExpiresAt이 null이면 거부한다 (QA Y-2 ①)', () => {
    const body = { ...ACCESS, ...BODY, refreshTokenExpiresAt: null, session: sessionExample() };
    expect(LoginResponseSchema.safeParse(body).success).toBe(false);
  });

  it('중첩 session이 깨지면 거부한다 — memberships[].selectable 누락 (QA Y-2 ②)', () => {
    const session = sessionExample();
    delete session.memberships[0]!.selectable;
    for (const refresh of [COOKIE, BODY]) {
      expect(LoginResponseSchema.safeParse({ ...ACCESS, ...refresh, session }).success).toBe(false);
    }
  });

  it('BODY 응답에 refresh 토큰이 없으면 거부한다', () => {
    expect(LoginResponseSchema.safeParse({ ...ACCESS, ...BODY, refreshToken: null, session: sessionExample() }).success).toBe(false);
    expect(LoginResponseSchema.safeParse({ ...ACCESS, ...BODY, refreshToken: '', session: sessionExample() }).success).toBe(false);
  });

  it('session이 없으면 거부한다', () => {
    expect(LoginResponseSchema.safeParse({ ...ACCESS, ...COOKIE }).success).toBe(false);
  });
});

describe('RefreshRequestSchema (01-auth 3.2)', () => {
  it.each([{}, { academyId: null }, { academyId: 3 }, { refreshToken: 'q3Zr', academyId: 3 }])('%j 통과', (body) => {
    expect(RefreshRequestSchema.parse(body)).toEqual(body);
  });

  it('본문 없음(undefined)은 {}로 통과 — 웹 COOKIE 재발급 (agy A1)', () => {
    expect(RefreshRequestSchema.parse(undefined)).toEqual({});
  });

  it("refreshToken ''은 문자열이라 통과 — '본문에 있음'(BODY)으로 보고 서버가 형식 오류 401 (QA Y-3, 3.2 처리 2·3)", () => {
    expect(RefreshRequestSchema.parse({ refreshToken: '' })).toEqual({ refreshToken: '' });
  });

  it('null 본문은 거부한다 (prefault는 undefined만 대신함)', () => {
    expect(RefreshRequestSchema.safeParse(null).success).toBe(false);
  });

  it.each([
    ['refreshToken', 123],
    ['refreshToken', null],
    ['academyId', '3'],
    ['academyId', 0],
    ['academyId', -1],
    ['academyId', 1.5],
    ['academyId', Number.MAX_SAFE_INTEGER + 1],
  ])('%s = %j → 거부', (field, value) => {
    const result = RefreshRequestSchema.safeParse({ [field]: value });
    expect(result.error?.issues[0]?.path).toEqual([field]);
  });
});

describe('RefreshResponseSchema (01-auth 3.2)', () => {
  it.each([
    ['COOKIE', COOKIE, 3],
    ['BODY', BODY, null],
  ])('%s 응답 + activeAcademyId(%s)를 통과시킨다', (_name, refresh, activeAcademyId) => {
    const body = { ...ACCESS, ...refresh, activeAcademyId };
    expect(RefreshResponseSchema.parse(body)).toEqual(body);
  });

  it('session은 넣지 않는다 (있어도 버림)', () => {
    const parsed = RefreshResponseSchema.parse({ ...ACCESS, ...COOKIE, activeAcademyId: 3, session: sessionExample() });
    expect(parsed).not.toHaveProperty('session');
  });

  it('activeAcademyId는 생략할 수 없다 (null로 줘야 함)', () => {
    expect(RefreshResponseSchema.safeParse({ ...ACCESS, ...COOKIE }).success).toBe(false);
  });

  it('COOKIE 응답에 refresh 토큰이 들어 있으면 거부한다', () => {
    const leaked = { ...ACCESS, ...COOKIE, refreshToken: BODY.refreshToken, activeAcademyId: null };
    expect(RefreshResponseSchema.safeParse(leaked).success).toBe(false);
  });

  it('refreshTransport가 없거나 모르는 값이면 거부한다', () => {
    const { refreshTransport: _r, ...noTransport } = { ...ACCESS, ...BODY, activeAcademyId: 3 };
    expect(RefreshResponseSchema.safeParse(noTransport).success).toBe(false);
    expect(RefreshResponseSchema.safeParse({ ...noTransport, refreshTransport: 'HEADER' }).success).toBe(false);
  });
});

describe('SwitchAcademyRequestSchema·ResponseSchema (01-auth 3.3)', () => {
  it('academyId는 필수 양의 정수(number)', () => {
    expect(SwitchAcademyRequestSchema.parse({ academyId: 5 })).toEqual({ academyId: 5 });
    for (const academyId of [undefined, null, '5', 0, -1, 2.5]) {
      expect(SwitchAcademyRequestSchema.safeParse({ academyId }).success).toBe(false);
    }
  });

  it('응답은 access + session, refresh 필드는 버린다', () => {
    const body = { ...ACCESS, session: sessionExample() };
    expect(SwitchAcademyResponseSchema.parse({ ...body, ...BODY })).toEqual(body);
    expect(SwitchAcademyResponseSchema.safeParse(ACCESS).success).toBe(false);
  });

  it('중첩 session이 깨지면 거부한다 (QA Y-2 ②)', () => {
    const session = sessionExample();
    session.state = 'UNKNOWN';
    expect(SwitchAcademyResponseSchema.safeParse({ ...ACCESS, session }).success).toBe(false);
  });
});

describe('LogoutRequestSchema (01-auth 3.5)', () => {
  it('빈 객체·문자열 refreshToken 통과, 문자열이 아니면 거부', () => {
    expect(LogoutRequestSchema.parse({})).toEqual({});
    expect(LogoutRequestSchema.parse(undefined)).toEqual({}); // 웹은 빈 본문 (agy A1)
    expect(LogoutRequestSchema.parse({ refreshToken: '' })).toEqual({ refreshToken: '' }); // QA Y-3 — 204 처리는 A6
    expect(LogoutRequestSchema.parse({ refreshToken: 'Yt8w' })).toEqual({ refreshToken: 'Yt8w' });
    expect(LogoutRequestSchema.safeParse({ refreshToken: 1 }).success).toBe(false);
  });
});
