/**
 * 아이디 형식 (01-auth 7장, ☑️Q9) — 값을 **정할 때**(가입 1-3~1-5) 쓰는 규칙. 로그인은 이 규칙을 검사하지 않는다.
 * trim → 소문자 → 영문으로 시작, 영문 소문자·숫자·밑줄, 4~20자. ASCII만이라 대소문자 변환이 로캘과 무관하다.
 * 문구는 designer 01-auth 7.3과 같은 문장이다.
 */
import { z } from 'zod';

export const LOGIN_ID_PATTERN = /^[a-z][a-z0-9_]{3,19}$/;

/** 칸 아래 도움말 */
export const LOGIN_ID_HELP_TEXT = '영문으로 시작해 영문·숫자·밑줄(_)로 4~20자';
/** 형식 오류(스키마 `error`) */
export const LOGIN_ID_FORMAT_MESSAGE =
  '아이디는 영문으로 시작하는 4~20자의 영문·숫자·밑줄(_)로 입력해 주세요 (예: haneul_mom)';

export const loginIdSchema = z
  .string({ error: LOGIN_ID_FORMAT_MESSAGE })
  .trim()
  .toLowerCase()
  .regex(LOGIN_ID_PATTERN, { error: LOGIN_ID_FORMAT_MESSAGE });
