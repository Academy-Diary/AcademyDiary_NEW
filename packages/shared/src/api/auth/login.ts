/**
 * `POST /api/v1/auth/login` (01-auth 3.1).
 * 로그인은 **필수 + 최대 길이만** 검사한다. 아이디 형식·비밀번호 규칙(validation/)은 검사하지 않는다
 * — 형식에 안 맞는 아이디는 없는 아이디로 401(규칙이 바뀐 옛 계정도 로그인 가능해야 함, designer B-6).
 */
import { z } from 'zod';

import { AuthProduct, RefreshTransport } from '../../domain/account.js';
import { SessionResponseSchema } from '../common/session.js';
import { accessTokenFields, bodyRefreshFields, cookieRefreshFields } from './token-fields.js';

/** 로그인 아이디 최대 길이(trim 후) */
export const LOGIN_ID_INPUT_MAX_LENGTH = 30;
/** 로그인 비밀번호 최대 길이(trim 안 함) */
export const PASSWORD_INPUT_MAX_LENGTH = 128;

const LOGIN_ID_REQUIRED = '아이디를 입력해 주세요';
const PASSWORD_REQUIRED = '비밀번호를 입력해 주세요';
/** 길이 초과 문구 (사용자 결정 S-1 2026-12-03 — 프론트는 입력 칸 maxLength 30/128로 막는다) */
const LOGIN_ID_TOO_LONG = `아이디는 ${LOGIN_ID_INPUT_MAX_LENGTH}자 이하로 입력해 주세요`;
const PASSWORD_TOO_LONG = `비밀번호는 ${PASSWORD_INPUT_MAX_LENGTH}자 이하로 입력해 주세요`;

/**
 * 타입 오류(없음·null·문자열 아님)에만 필수 문구를 쓴다. 스키마 수준 `error`는 `.max()` 같은 검사 issue에도 적용되므로
 * 문자열 하나로 두면 "30자 초과"에도 필수 문구가 나간다 → 그 밖 issue는 `undefined`를 돌려 각 검사의 문구로 넘긴다.
 * 입력값은 문구에 쓰지 않는다(00-common 5.4).
 */
const requiredOnTypeError = (message: string) => (issue: { code?: string }) =>
  issue.code === 'invalid_type' ? message : undefined;

export const LoginRequestSchema = z.object({
  /** trim → 1~30자 → 소문자 (`" Daon_Chief "` → `"daon_chief"`) */
  loginId: z
    .string({ error: requiredOnTypeError(LOGIN_ID_REQUIRED) })
    .trim()
    .min(1, { error: LOGIN_ID_REQUIRED })
    .max(LOGIN_ID_INPUT_MAX_LENGTH, { error: LOGIN_ID_TOO_LONG })
    .toLowerCase(),
  /** 공백도 비밀번호의 일부 — trim 안 함 */
  password: z
    .string({ error: requiredOnTypeError(PASSWORD_REQUIRED) })
    .min(1, { error: PASSWORD_REQUIRED })
    .max(PASSWORD_INPUT_MAX_LENGTH, { error: PASSWORD_TOO_LONG }),
  /** 앱이 고정값으로 보낸다: web = `WEB`, mobile-web = `MOBILE` */
  product: z.enum(AuthProduct),
  /** web·셸 밖 모바일 웹 = `COOKIE`, 셸 안 = `BODY` */
  refreshTransport: z.enum(RefreshTransport),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/** 로그인 응답 — `refreshTransport` 판별 유니온, `session`은 세션 응답(3.4)과 같다 */
export const LoginResponseSchema = z.discriminatedUnion('refreshTransport', [
  z.object({ ...accessTokenFields, ...cookieRefreshFields, session: SessionResponseSchema }),
  z.object({ ...accessTokenFields, ...bodyRefreshFields, session: SessionResponseSchema }),
]);
export type LoginResponse = z.infer<typeof LoginResponseSchema>;
