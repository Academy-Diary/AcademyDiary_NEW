/**
 * 정수 쿼리·경로 변수 (00-common 3장, 사용자 결정 D-1 2026-12-02).
 * ID는 BIGINT AUTO_INCREMENT(2^53 미만)라 JSON number로 다룬다.
 *
 * 허용
 * - 문자열: **십진수 숫자열만** `^[1-9][0-9]*$` (0·선행 0·부호·공백·16진수·지수·소수점 거부)
 * - number: 양의 안전 정수만 (라우터 `validateSearch`가 숫자로 넘기는 경우)
 * - 그 밖(boolean·배열·객체·null·undefined)은 거부
 * 칸마다 issue는 항상 1개다(B3 `fieldErrors` 중복 방지).
 *
 * issue 코드 (B3 exceptionFactory의 00-common 5.4 변환 기준)
 * - 형식 밖 문자열(빈 문자열 포함) → `invalid_format` → INVALID_FORMAT
 * - 문자열·숫자가 아닌 값, 정수가 아닌 number → `invalid_type` → INVALID_TYPE
 * - 범위 밖 → `too_small`/`too_big` → OUT_OF_RANGE
 *   - 0 이하: number(`0`, `-1`)와 **정수 표기 문자열(`'0'`, `'-1'`)** 모두 `too_small` (B1 이월 R1-1, 2026-12-02 B3).
 *     같은 값이 쿼리(문자열)로 오든 라우터 `validateSearch`(number)로 오든 같은 필드 코드가 되도록 통일했다.
 *     형식은 맞고 값만 범위 밖이므로 "범위" 쪽(OUT_OF_RANGE)으로 맞춘다. `'-0'`·`'+1'`·`'01'`은 정수 표기가 아니므로 형식 오류
 *   - 최대값·안전 정수 초과 → `too_big`
 * - 참고: 빈 문자열·null은 여기서 INVALID_FORMAT/INVALID_TYPE이지만, B3 파이프가 **원본 값**을 보고 REQUIRED로 바꾼다
 *   (00-common 5.4 "입력이 undefined/null/빈 문자열이면 REQUIRED", 선택 칸의 빈 문자열은 INVALID_FORMAT).
 */
import { z } from 'zod';

const DECIMAL_POSITIVE_INT = /^[1-9][0-9]*$/;
/** 0 또는 음의 정수 표기 (`'0'`, `'-12'`) — 형식은 맞고 범위만 밖 */
const DECIMAL_NON_POSITIVE_INT = /^(?:0|-[1-9][0-9]*)$/;

export interface PositiveIntParamOptions {
  /** 한국어 오류 문구 (모든 issue에 같은 문구) */
  message: string;
  /** 최대값 (포함). 없으면 Number.MAX_SAFE_INTEGER */
  max?: number;
}

/** 양의 정수 쿼리·경로 변수 스키마. 입력은 unknown, 출력은 number */
export function positiveIntParam({ message, max = Number.MAX_SAFE_INTEGER }: PositiveIntParamOptions) {
  return z.unknown().transform((value, ctx): number => {
    let parsed: number;
    if (typeof value === 'string') {
      if (DECIMAL_NON_POSITIVE_INT.test(value)) {
        ctx.addIssue({ code: 'too_small', origin: 'number', minimum: 1, inclusive: true, message });
        return z.NEVER;
      }
      if (!DECIMAL_POSITIVE_INT.test(value)) {
        ctx.addIssue({ code: 'invalid_format', format: 'regex', pattern: DECIMAL_POSITIVE_INT.source, message });
        return z.NEVER;
      }
      parsed = Number(value);
    } else if (typeof value === 'number') {
      if (!Number.isInteger(value)) {
        ctx.addIssue({ code: 'invalid_type', expected: 'int', message });
        return z.NEVER;
      }
      if (value < 1) {
        ctx.addIssue({ code: 'too_small', origin: 'number', minimum: 1, inclusive: true, message });
        return z.NEVER;
      }
      parsed = value;
    } else {
      ctx.addIssue({ code: 'invalid_type', expected: 'number', message });
      return z.NEVER;
    }
    if (parsed > max || !Number.isSafeInteger(parsed)) {
      ctx.addIssue({ code: 'too_big', origin: 'number', maximum: max, inclusive: true, message });
      return z.NEVER;
    }
    return parsed;
  });
}

/** `@Param('lectureId', { schema: IdParamSchema })` */
export const IdParamSchema = positiveIntParam({ message: '올바른 ID가 아니에요.' });
