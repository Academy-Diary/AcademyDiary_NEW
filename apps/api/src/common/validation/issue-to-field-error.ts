/**
 * 검증 issue → `fieldErrors` 변환 (00-common 5.4, 0-5 계획 4.3). 변환은 이 파일 한 곳에서만 한다.
 *
 * 필드 코드
 * | 조건 | code |
 * |---|---|
 * | 원본 값이 `undefined` | REQUIRED |
 * | 원본 값이 `null`·`''`·**공백뿐인 문자열** 이고 그 칸이 **필수** | REQUIRED |
 * | 원본 값이 `''`·공백뿐인 문자열 이고 그 칸이 **선택**(예: `?cursor=`) | INVALID_FORMAT (빈 값을 "보냈다" = 형식이 틀림) |
 * | 원본 값이 `null` 이고 그 칸이 선택(nullable 아님) | issue 코드대로 (보통 INVALID_TYPE) |
 * | `invalid_type` | INVALID_TYPE |
 * | `invalid_format`·`invalid_value`(enum)·`custom` | INVALID_FORMAT |
 * | `too_small`/`too_big` + origin 문자열·배열·Set·파일 | TOO_SHORT / TOO_LONG |
 * | `too_small`/`too_big` + origin 숫자·bigint·날짜 | OUT_OF_RANGE |
 * | 그 밖 (`not_multiple_of`·`unrecognized_keys`·`invalid_union`·`invalid_key`·`invalid_element` …) | INVALID |
 *
 * - 공백뿐인 문자열(`'   '`)은 `''`과 같게 본다(1-1 QA Y-1): trim하는 칸(아이디 등)은 trim 뒤 `''`이라 `too_small`이 나는데,
 *   원본 값만 보면 TOO_SHORT가 되어 01-auth 3.1 "`REQUIRED`"와 어긋난다. trim하지 않는 칸에서 공백뿐인 값이 통과하면 issue 자체가 없어 영향 없음.
 * - REQUIRED 판정은 **원본 값**으로 한다: Zod 4의 Standard Schema `validate`는 issue에서 `input`을 지운다(B1 확인).
 * - 필수/선택 판정: 그 칸을 지운 입력으로 한 번 더 검증해 같은 칸에 issue가 남으면 필수(스키마 구조를 해석하지 않는 방식 —
 *   `.optional()`·`.default()`·`.nullish()` 어느 것이든 동작). 실패한 요청에서 `''`·`null` 칸이 있을 때만 실행된다.
 * - `field`는 경로를 점으로 이은 것(배열은 인덱스, 예: `children.1.name`). 경로가 비면(경로 변수·단일 쿼리 키) 파라미터 이름.
 * - 같은 칸에 issue가 여러 개면 **첫 번째만** 남긴다(한 칸에 에러 1개).
 * - 상한(QA B3-1): `fieldErrors`는 최대 `MAX_FIELD_ERRORS`(50)개 — 앞의 것만. 살펴보는 issue도 최대 `MAX_ISSUES_SCANNED`개.
 *   필수/선택 재검증은 새 칸을 `fieldErrors`에 넣을 때만 하므로 **최대 50회** → `[null × 20000]` 같은 입력도 입력 크기 × 50 이하.
 *   재검증 결과는 칸(실제 경로, 배열 인덱스 포함)마다 따로 판정한다 — 배열 원소마다 필수 여부가 다를 수 있다
 *   (discriminatedUnion 원소·원소별 superRefine·튜플, QA R1-1). 인덱스를 묶어 재사용하지 않는다.
 * - 재검증 중 스키마가 예외를 던지면 그 칸을 **필수**로 본다(500이 아니라 400 유지, QA B3-4).
 * - `message`는 스키마의 문구(shared 스키마가 한국어 문구를 정한다). 입력값은 넣지 않는다.
 */
import type { ArgumentMetadata } from '@nestjs/common';
import { type FieldError, FieldErrorCode } from '@academy/shared';

export type StandardSchema = NonNullable<ArgumentMetadata['schema']>;
export type StandardIssue = NonNullable<Awaited<ReturnType<StandardSchema['~standard']['validate']>>['issues']>[number];
type PathSegment = NonNullable<StandardIssue['path']>[number];

/** 응답 `fieldErrors` 최대 개수 */
export const MAX_FIELD_ERRORS = 50;
/** 살펴보는 issue 최대 개수 (같은 칸 중복을 건너뛰느라 너무 많이 돌지 않게) */
export const MAX_ISSUES_SCANNED = MAX_FIELD_ERRORS * 20;

const LENGTH_ORIGINS: ReadonlySet<string> = new Set(['string', 'array', 'set', 'file']);
const RANGE_ORIGINS: ReadonlySet<string> = new Set(['number', 'int', 'bigint', 'date']);

function segmentKey(segment: PathSegment): PropertyKey {
  return typeof segment === 'object' && segment !== null ? segment.key : segment;
}

export function issuePath(issue: StandardIssue): PropertyKey[] {
  return (issue.path ?? []).map(segmentKey);
}

export function fieldName(path: readonly PropertyKey[], parameterName?: string): string {
  if (path.length === 0) {
    return parameterName ?? '';
  }
  return path.map((key) => String(key)).join('.');
}

/** 원본 입력에서 경로의 값. **자체 속성만** 읽는다(`toString` 같은 프로토타입 속성은 없는 것으로, agy 6). 중간이 객체가 아니면 undefined */
export function valueAtPath(input: unknown, path: readonly PropertyKey[]): unknown {
  let current: unknown = input;
  for (const key of path) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, key)) {
      return undefined;
    }
    current = (current as Record<PropertyKey, unknown>)[key];
  }
  return current;
}


/** 경로의 칸을 지운 얕은 사본 (경로 위 컨테이너만 복사, 원본은 바꾸지 않음). 경로가 비면 undefined */
export function withoutPath(input: unknown, path: readonly PropertyKey[]): unknown {
  if (path.length === 0 || typeof input !== 'object' || input === null) {
    return path.length === 0 ? undefined : input;
  }
  const [head, ...rest] = path as [PropertyKey, ...PropertyKey[]];
  if (Array.isArray(input)) {
    const copy = input.slice();
    const index = Number(head);
    copy[index] = rest.length === 0 ? undefined : withoutPath(copy[index], rest);
    return copy;
  }
  const copy: Record<PropertyKey, unknown> = { ...(input as Record<PropertyKey, unknown>) };
  if (rest.length === 0) {
    delete copy[head];
  } else {
    copy[head] = withoutPath(copy[head], rest);
  }
  return copy;
}

function samePath(a: readonly PropertyKey[], b: readonly PropertyKey[]): boolean {
  return a.length === b.length && a.every((key, i) => String(key) === String(b[i]));
}

/** 그 칸이 비어 있어도(undefined) 통과하는 칸인지. 스키마가 예외를 던지면 false(필수로 본다) */
async function isOptionalField(schema: StandardSchema, input: unknown, path: readonly PropertyKey[]): Promise<boolean> {
  try {
    const result = await schema['~standard'].validate(withoutPath(input, path));
    return !result.issues?.some((issue) => samePath(issuePath(issue), path));
  } catch {
    return false;
  }
}

/** issue 코드(+origin) → 필드 코드 (REQUIRED 판정 전) */
export function fieldCodeOfIssue(issue: StandardIssue): FieldErrorCode {
  const { code, origin } = issue as { code?: unknown; origin?: unknown };
  switch (code) {
    case 'invalid_type':
      return FieldErrorCode.INVALID_TYPE;
    case 'invalid_format':
    case 'invalid_value':
    case 'custom':
      return FieldErrorCode.INVALID_FORMAT;
    case 'too_small':
    case 'too_big': {
      const kind = typeof origin === 'string' ? origin : '';
      if (LENGTH_ORIGINS.has(kind)) return code === 'too_small' ? FieldErrorCode.TOO_SHORT : FieldErrorCode.TOO_LONG;
      if (RANGE_ORIGINS.has(kind)) return FieldErrorCode.OUT_OF_RANGE;
      return FieldErrorCode.INVALID;
    }
    default:
      return FieldErrorCode.INVALID;
  }
}

export interface IssueConversionContext {
  schema: StandardSchema;
  /** 검증 전 원본 값 */
  input: unknown;
  /** `@Param('id')`·`@Query('q')`처럼 이름 있는 파라미터 */
  parameterName?: string;
}

/** `''` 또는 공백 문자(`String.prototype.trim`이 지우는 문자)뿐인 문자열 */
function isBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() === '';
}

export async function issuesToFieldErrors(
  issues: readonly StandardIssue[],
  { schema, input, parameterName }: IssueConversionContext,
): Promise<FieldError[]> {
  const byField = new Map<string, FieldError>();
  const scanned = issues.length > MAX_ISSUES_SCANNED ? issues.slice(0, MAX_ISSUES_SCANNED) : issues;
  for (const issue of scanned) {
    if (byField.size >= MAX_FIELD_ERRORS) {
      break;
    }
    const path = issuePath(issue);
    const field = fieldName(path, parameterName);
    if (byField.has(field)) {
      continue; // 같은 칸은 첫 issue만
    }
    const original = valueAtPath(input, path);
    let code = fieldCodeOfIssue(issue);
    if (original === undefined) {
      code = FieldErrorCode.REQUIRED;
    } else if (original === null || isBlankString(original)) {
      const optional = await isOptionalField(schema, input, path);
      if (!optional) {
        code = FieldErrorCode.REQUIRED;
      } else if (original !== null) {
        code = FieldErrorCode.INVALID_FORMAT;
      }
    }
    byField.set(field, { field, code, message: issue.message });
  }
  return [...byField.values()];
}
