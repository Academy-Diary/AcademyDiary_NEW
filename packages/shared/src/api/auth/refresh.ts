/**
 * `POST /api/v1/auth/refresh` (01-auth 3.2, 00-common 7.3·7.4).
 * 토큰 출처: 본문 `refreshToken`이 있으면 BODY, 없으면 쿠키 `ad_rt`(COOKIE).
 * 토큰 형식(base64url 43자)은 서버가 검사해 401 `AUTH_REFRESH_INVALID`로 응답한다 — 요청 스키마는 문자열인지만 본다.
 * 빈 문자열 `''`도 "본문에 있음"(BODY)으로 본다 → 43자가 아니므로 401(쿠키로 넘어가지 않음). 400은 문자열이 아닐 때뿐(3.2 검증 표).
 * 본문 없는 요청(웹 COOKIE, `academyId` 모름 — Express는 본문이 없으면 `req.body`가 undefined)은 `{}`로 보고 통과시킨다(`prefault`).
 */
import { z } from 'zod';

import { EntityId } from '../common/entity-id.js';
import { accessTokenFields, bodyRefreshFields, cookieRefreshFields } from './token-fields.js';

export const RefreshRequestSchema = z
  .object({
    /** BODY 세션(셸)만 보낸다. COOKIE 세션은 보내지 않음 */
    refreshToken: z.string().optional(),
    /** 지금 쓰는 활성 학원. 모르면 생략 또는 null */
    academyId: EntityId.nullable().optional(),
  })
  .prefault({});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

/** 새 access의 `aid`(null 가능). 보낸 `academyId`와 다르면 프론트는 세션을 다시 받는다 */
const activeAcademyId = EntityId.nullable();

/** 재발급 응답 — `session`은 넣지 않는다(앱 시작 때는 재발급 → `GET /auth/session`) */
export const RefreshResponseSchema = z.discriminatedUnion('refreshTransport', [
  z.object({ ...accessTokenFields, ...cookieRefreshFields, activeAcademyId }),
  z.object({ ...accessTokenFields, ...bodyRefreshFields, activeAcademyId }),
]);
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;
