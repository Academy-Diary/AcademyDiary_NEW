/**
 * `POST /api/v1/auth/logout` (01-auth 3.5). 응답 204(본문 없음).
 * 대상 세션: ① 본문 `refreshToken` → ② 쿠키 `ad_rt` → ③ Bearer의 `sid`(만료 허용). 못 찾거나 형식이 틀려도 204.
 * 400은 `refreshToken`이 문자열이 아닐 때뿐이다. 빈 문자열 `''`도 문자열이라 통과(형식이 틀린 토큰 → 204).
 * 웹은 빈 본문을 보낸다 → Express는 `req.body`가 undefined → `{}`로 보고 통과시킨다(`prefault`).
 */
import { z } from 'zod';

export const LogoutRequestSchema = z
  .object({
    /** 셸(BODY)만 보낸다. 웹은 빈 본문 */
    refreshToken: z.string().optional(),
  })
  .prefault({});
export type LogoutRequest = z.infer<typeof LogoutRequestSchema>;
