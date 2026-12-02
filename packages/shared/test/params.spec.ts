/** 정수 쿼리·경로 변수 — 사용자 결정 D-1(2026-12-02): 십진수 숫자열만, number면 양의 안전 정수만 */
import { describe, expect, it } from 'vitest';

import { IdParamSchema, PageQuerySchema, positiveIntParam } from '../src/api/common/index.js';

const REJECTED: [string, unknown][] = [
  ['16진수', '0x1F'],
  ['지수', '1e2'],
  ['앞뒤 공백', ' 3 '],
  ['선행 0', '03'],
  ['0', '0'],
  ['+ 부호', '+3'],
  ['- 부호', '-3'],
  ['소수점', '3.0'],
  ['빈 문자열', ''],
  ['문자', 'abc'],
  ['2^53 문자열', '9007199254740992'],
  ['boolean', true],
  ['배열', ['2']],
  ['객체', { value: 2 }],
  ['null', null],
  ['2^53 number', 2 ** 53],
  ['0 number', 0],
  ['음수 number', -1],
  ['소수 number', 1.5],
  ['NaN', Number.NaN],
  ['Infinity', Number.POSITIVE_INFINITY],
];

describe('positiveIntParam / IdParamSchema', () => {
  it.each([
    ['1', 1],
    ['20', 20],
    ['9007199254740991', Number.MAX_SAFE_INTEGER],
    [7, 7],
  ] as const)('통과: %j → %d', (input, expected) => {
    expect(IdParamSchema.parse(input)).toBe(expected);
  });

  it.each(REJECTED)('거부(%s) — issue 1개, 한국어 문구', (_label, input) => {
    const result = IdParamSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.message).toBe('올바른 ID가 아니에요.');
  });

  it('issue 코드: 형식 → invalid_format, 타입 → invalid_type, 범위 → too_small/too_big (B3 변환 기준)', () => {
    const code = (input: unknown) => IdParamSchema.safeParse(input).error?.issues[0]?.code;
    expect(code('0x1F')).toBe('invalid_format');
    expect(code('')).toBe('invalid_format');
    expect(code('-0')).toBe('invalid_format');
    expect(code('+1')).toBe('invalid_format');
    expect(code('01')).toBe('invalid_format');
    expect(code(true)).toBe('invalid_type');
    expect(code(null)).toBe('invalid_type');
    expect(code(1.5)).toBe('invalid_type');
    expect(code(0)).toBe('too_small');
    expect(code('9007199254740992')).toBe('too_big');
    expect(code(2 ** 53)).toBe('too_big');
  });

  // B1 이월 R1-1: 같은 값이 문자열(쿼리)·number(validateSearch) 어느 쪽으로 와도 같은 코드
  it.each([
    ['0', 0],
    ['-1', -1],
    ['-25', -25],
  ] as const)('0 이하는 문자열 %j·number %d 모두 too_small', (asString, asNumber) => {
    const code = (input: unknown) => IdParamSchema.safeParse(input).error?.issues[0]?.code;
    expect(code(asString)).toBe('too_small');
    expect(code(asNumber)).toBe('too_small');
    expect(code(asString)).toBe(code(asNumber));
  });

  it('max 옵션', () => {
    const schema = positiveIntParam({ message: '범위 밖', max: 10 });
    expect(schema.parse('10')).toBe(10);
    const result = schema.safeParse('11');
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.code).toBe('too_big');
  });
});

describe('PageQuerySchema도 같은 규칙', () => {
  it.each(REJECTED.filter(([, v]) => v !== null))('page 거부(%s)', (_label, input) => {
    const result = PageQuerySchema.safeParse({ page: input });
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.path).toEqual(['page']);
  });
  it.each([' 3 ', '03', '1e1', '0x10', '20.0', true])('size 거부: %j', (input) => {
    expect(PageQuerySchema.safeParse({ size: input }).success).toBe(false);
  });
  it('number 입력·기본값·최대값', () => {
    expect(PageQuerySchema.parse({ page: 2, size: 100 })).toEqual({ page: 2, size: 100 });
    expect(PageQuerySchema.parse({})).toEqual({ page: 1, size: 20 });
    expect(PageQuerySchema.safeParse({ size: 101 }).error?.issues[0]?.message).toBe('한 번에 1~100개까지 볼 수 있어요.');
  });
});
