/**
 * `POST /api/v1/auth/switch-academy` (01-auth 3.3).
 * `selectable = true`인 소속만 전환된다: 목록 밖 → 404 `NOT_FOUND`, 선택 불가 → 409 `ACADEMY_NOT_SELECTABLE`.
 * refresh는 회전하지 않으므로 응답에 refresh 필드가 없다.
 */
import { z } from 'zod';

import { EntityId } from '../common/entity-id.js';
import { SessionResponseSchema } from '../common/session.js';
import { accessTokenFields } from './token-fields.js';

export const SwitchAcademyRequestSchema = z.object({
  /** 필수, 양의 정수(number) */
  academyId: EntityId,
});
export type SwitchAcademyRequest = z.infer<typeof SwitchAcademyRequestSchema>;

export const SwitchAcademyResponseSchema = z.object({
  ...accessTokenFields,
  session: SessionResponseSchema,
});
export type SwitchAcademyResponse = z.infer<typeof SwitchAcademyResponseSchema>;
