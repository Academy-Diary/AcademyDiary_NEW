/**
 * 에러 응답 본문 (00-common 5.1). 모든 4xx·5xx 응답이 이 형식이다.
 * `{ status, code, message, requestId, fieldErrors?, details? }`
 */
import { z } from 'zod';

import { ErrorCode, FieldErrorCode } from './error-codes.js';

export const FieldErrorSchema = z.object({
  /** 요청 본문(또는 쿼리·경로 변수) 기준 점 경로. 배열은 인덱스 (예: `children.1.name`) */
  field: z.string(),
  code: z.enum(FieldErrorCode),
  message: z.string(),
});
export type FieldError = z.infer<typeof FieldErrorSchema>;

export const ApiErrorBodySchema = z.object({
  /** HTTP 상태 코드와 같은 값 (에러 응답이므로 400~599) */
  status: z.number().int().min(400).max(599),
  /** 화면 분기의 유일한 기준 */
  code: z.enum(ErrorCode),
  /** 한국어 기본 문구. 프론트는 code별 문구가 있으면 그것을 쓴다 */
  message: z.string(),
  /** 요청 ID (응답 헤더 `X-Request-Id`와 같은 값) */
  requestId: z.string(),
  /** 입력 칸에 붙일 에러가 있을 때만 있다 */
  fieldErrors: z.array(FieldErrorSchema).optional(),
  /** 기능 명세가 정의한 추가 정보가 있을 때만 있다 */
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;
