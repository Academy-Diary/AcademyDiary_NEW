import { describe, expect, it } from 'vitest';

import {
  LOGIN_ID_FORMAT_MESSAGE,
  LOGIN_ID_HELP_TEXT,
  loginIdSchema,
  PASSWORD_FORMAT_MESSAGE,
  PASSWORD_HELP_TEXT,
  passwordSchema,
} from '../src/validation/index.js';

describe('문구 (01-auth 7장 = designer 7.3)', () => {
  it('도움말·형식 오류 문장이 명세와 같다', () => {
    expect(LOGIN_ID_HELP_TEXT).toBe('영문으로 시작해 영문·숫자·밑줄(_)로 4~20자');
    expect(LOGIN_ID_FORMAT_MESSAGE).toBe(
      '아이디는 영문으로 시작하는 4~20자의 영문·숫자·밑줄(_)로 입력해 주세요 (예: haneul_mom)',
    );
    expect(PASSWORD_HELP_TEXT).toBe('영문과 숫자를 섞어 8~64자');
    expect(PASSWORD_FORMAT_MESSAGE).toBe(
      '비밀번호는 영문과 숫자를 섞어 8~64자로 입력해 주세요. 띄어쓰기는 쓸 수 없어요.',
    );
  });
});

describe('loginIdSchema', () => {
  it.each([
    ['admin', 'admin'], // 시드 운영자 아이디
    ['abcd', 'abcd'], // 4자
    ['a'.repeat(20), 'a'.repeat(20)], // 20자
    ['haneul_mom', 'haneul_mom'],
    ['a_1_', 'a_1_'],
    ['  Daon_Chief  ', 'daon_chief'], // trim + 소문자
    ['ABCD', 'abcd'],
  ])('%j → %j', (input, output) => {
    expect(loginIdSchema.parse(input)).toBe(output);
  });

  it.each([
    'abc', // 3자
    'a'.repeat(21), // 21자
    '1abc', // 숫자 시작
    '_abc', // 밑줄 시작
    'ab cd', // 가운데 공백
    'ab-cd',
    'ab.cd',
    '한글아이디',
    'abc한',
    'ａｂｃｄ', // 전각 영문
    'ＡＢＣＤ', // 전각 대문자(소문자로 바꿔도 전각)
    'abcd​', // 폭 없는 공백
    '',
    '    ',
  ])('%j → 거부, issue 1개·같은 문구', (input) => {
    const result = loginIdSchema.safeParse(input);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.message).toBe(LOGIN_ID_FORMAT_MESSAGE);
  });

  it.each([undefined, null, 1234])('문자열이 아님(%j) → 같은 문구', (input) => {
    expect(loginIdSchema.safeParse(input).error?.issues[0]?.message).toBe(LOGIN_ID_FORMAT_MESSAGE);
  });
});

describe('passwordSchema', () => {
  it.each([
    'abcdefg1', // 8자
    `a1${'x'.repeat(62)}`, // 64자
    'A1!@#$%^&*()',
    '1234567a',
    'Z9~`{}[]|\\:;"\'<>,.?/',
  ])('%j 통과(값 그대로, trim 안 함)', (input) => {
    expect(passwordSchema.parse(input)).toBe(input);
  });

  it.each([
    'abcdef1', // 7자
    `a1${'x'.repeat(63)}`, // 65자
    'abcdefgh', // 숫자 없음
    '12345678', // 영문 없음
    '!@#$%^&*',
    'abcd 1234', // 가운데 공백
    ' abcd1234', // 앞 공백(trim하지 않으므로 거부)
    'abcd1234 ',
    'abcd\t1234',
    '비밀번호abc123',
    'ａｂｃｄ１２３４', // 전각
    'abcd1234é',
    '',
  ])('%j → 거부, issue 1개·같은 문구', (input) => {
    const result = passwordSchema.safeParse(input);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.message).toBe(PASSWORD_FORMAT_MESSAGE);
  });

  it.each([undefined, null, 12345678])('문자열이 아님(%j) → 같은 문구', (input) => {
    expect(passwordSchema.safeParse(input).error?.issues[0]?.message).toBe(PASSWORD_FORMAT_MESSAGE);
  });
});
