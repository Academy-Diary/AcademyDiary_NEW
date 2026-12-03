/**
 * JSON 본문·응답의 ID (BIGINT AUTO_INCREMENT, 2^53 미만 → JSON number).
 * 양의 안전 정수만(`z.number().int()`는 안전 정수 범위만 통과). 경로·쿼리 변수는 `IdParamSchema`(params.ts)를 쓴다.
 * 패키지 진입점에서 내보내지 않는 내부 모듈이다.
 */
import { z } from 'zod';

export const EntityId = z.number().int().positive();
