import { z } from 'zod';

import {
  MAX_FIELD_ERRORS,
  MAX_ISSUES_SCANNED,
  fieldCodeOfIssue,
  fieldName,
  issuesToFieldErrors,
  type StandardIssue,
  type StandardSchema,
  valueAtPath,
  withoutPath,
} from './issue-to-field-error.js';

async function convert(schema: StandardSchema, input: unknown, parameterName?: string) {
  const result = await schema['~standard'].validate(input);
  expect(result.issues).toBeDefined();
  return issuesToFieldErrors(result.issues!, { schema, input, ...(parameterName ? { parameterName } : {}) });
}

const codes = (errors: { field: string; code: string }[]) => Object.fromEntries(errors.map((e) => [e.field, e.code]));

describe('fieldCodeOfIssue — Zod 4.6 issue 코드 → 00-common 5.4', () => {
  const issueOf = (schema: z.ZodType, input: unknown) => schema.safeParse(input).error!.issues[0] as StandardIssue;

  it.each([
    ['invalid_type', z.string(), 3, 'INVALID_TYPE'],
    ['invalid_format(email)', z.email(), 'x', 'INVALID_FORMAT'],
    ['invalid_format(regex)', z.string().regex(/^a$/), 'b', 'INVALID_FORMAT'],
    ['invalid_value(enum)', z.enum(['A', 'B']), 'C', 'INVALID_FORMAT'],
    ['custom(refine)', z.string().refine(() => false), 'x', 'INVALID_FORMAT'],
    ['too_small(string)', z.string().min(3), 'ab', 'TOO_SHORT'],
    ['too_big(string)', z.string().max(1), 'ab', 'TOO_LONG'],
    ['too_small(array)', z.array(z.number()).min(1), [], 'TOO_SHORT'],
    ['too_big(array)', z.array(z.number()).max(0), [1], 'TOO_LONG'],
    ['too_small(set)', z.set(z.number()).min(1), new Set(), 'TOO_SHORT'],
    ['too_small(number)', z.number().min(1), 0, 'OUT_OF_RANGE'],
    ['too_big(number)', z.number().max(1), 2, 'OUT_OF_RANGE'],
    ['too_big(int)', z.int().max(1), 2, 'OUT_OF_RANGE'],
    ['too_small(bigint)', z.bigint().min(1n), 0n, 'OUT_OF_RANGE'],
    ['too_small(date)', z.date().min(new Date(1000)), new Date(0), 'OUT_OF_RANGE'],
    ['not_multiple_of', z.number().multipleOf(3), 4, 'INVALID'],
    ['unrecognized_keys', z.strictObject({}), { a: 1 }, 'INVALID'],
    ['invalid_union', z.union([z.string(), z.number()]), true, 'INVALID'],
  ] as const)('%s', (_label, schema, input, expected) => {
    expect(fieldCodeOfIssue(issueOf(schema, input))).toBe(expected);
  });

  it.each(['invalid_key', 'invalid_element'])('%s → INVALID', (code) => {
    expect(fieldCodeOfIssue({ code, message: 'x', path: [] } as StandardIssue)).toBe('INVALID');
  });

  it('Zod가 아닌 issue(code 없음) → INVALID', () => {
    expect(fieldCodeOfIssue({ message: 'x' })).toBe('INVALID');
  });
});

describe('issuesToFieldErrors', () => {
  const Body = z.object({
    name: z.string({ error: '이름을 입력해 주세요' }),
    age: z.number(),
    nickname: z.string().min(2).optional(),
    memo: z.string().nullish(),
    size: z.string().regex(/^\d+$/).default('20'),
    children: z.array(z.object({ name: z.string() })).optional(),
  });

  it('누락·null·빈 문자열(필수) → REQUIRED', async () => {
    expect(codes(await convert(Body, {}))).toEqual({ name: 'REQUIRED', age: 'REQUIRED' });
    expect(codes(await convert(Body, { name: null, age: '' }))).toEqual({ name: 'REQUIRED', age: 'REQUIRED' });
  });

  it('선택 칸(.optional·.default)의 빈 문자열 → INVALID_FORMAT', async () => {
    const errors = await convert(Body, { name: 'a', age: 1, nickname: '', size: '' });
    expect(codes(errors)).toEqual({ nickname: 'INVALID_FORMAT', size: 'INVALID_FORMAT' });
  });

  it('공백뿐인 문자열은 빈 문자열과 같다 — trim 칸 필수 → REQUIRED, 선택 → INVALID_FORMAT (1-1 QA Y-1)', async () => {
    const Trimmed = z.object({
      loginId: z.string().trim().min(1, { error: '아이디를 입력해 주세요' }),
      nick: z.string().trim().min(2).optional(),
    });
    const errors = await convert(Trimmed, { loginId: ' \t\n ', nick: '   ' });
    expect(codes(errors)).toEqual({ loginId: 'REQUIRED', nick: 'INVALID_FORMAT' });
    expect(errors[0]?.message).toBe('아이디를 입력해 주세요');
    // 공백이 아닌 짧은 값은 그대로 TOO_SHORT
    expect(codes(await convert(Trimmed, { loginId: 'a', nick: ' a ' }))).toEqual({ nick: 'TOO_SHORT' });
  });

  it('선택 칸(nullable 아님)의 null → issue 코드대로 INVALID_TYPE', async () => {
    expect(codes(await convert(Body, { name: 'a', age: 1, nickname: null }))).toEqual({ nickname: 'INVALID_TYPE' });
  });

  it('중첩·배열 경로는 점 경로, 중간 배열 원소가 비어도 REQUIRED', async () => {
    const errors = await convert(Body, { name: 'a', age: 1, children: [{ name: 'x' }, {}, { name: 3 }] });
    expect(codes(errors)).toEqual({ 'children.1.name': 'REQUIRED', 'children.2.name': 'INVALID_TYPE' });
  });

  it('같은 칸에 issue가 여러 개면 첫 번째만', async () => {
    const schema = z.object({ code: z.string().min(3, { error: '첫 문구' }).regex(/^[A-Z]+$/, { error: '둘째 문구' }) });
    const errors = await convert(schema, { code: 'ab' });
    expect(errors).toEqual([{ field: 'code', code: 'TOO_SHORT', message: '첫 문구' }]);
  });

  it('메시지는 스키마 문구, 입력값은 들어가지 않는다', async () => {
    const errors = await convert(z.object({ email: z.email({ error: '이메일 형식이 아니에요' }) }), {
      email: 'secret@@value',
    });
    expect(errors).toEqual([{ field: 'email', code: 'INVALID_FORMAT', message: '이메일 형식이 아니에요' }]);
    expect(JSON.stringify(errors)).not.toContain('secret');
  });

  it('경로가 비면 파라미터 이름(@Param·@Query 단일 키), 없으면 빈 문자열', async () => {
    expect(codes(await convert(z.string().regex(/^\d+$/), 'x', 'lectureId'))).toEqual({ lectureId: 'INVALID_FORMAT' });
    expect(codes(await convert(z.string(), undefined, 'q'))).toEqual({ q: 'REQUIRED' });
    expect(codes(await convert(z.object({}), 'not-object'))).toEqual({ '': 'INVALID_TYPE' });
  });

  it('선택 단일 파라미터의 빈 문자열 → INVALID_FORMAT, 필수 → REQUIRED', async () => {
    expect(codes(await convert(z.string().min(1).optional(), '', 'q'))).toEqual({ q: 'INVALID_FORMAT' });
    expect(codes(await convert(z.string().min(1), '', 'q'))).toEqual({ q: 'REQUIRED' });
  });

  it('판정용 재검증이 원본 입력을 바꾸지 않는다', async () => {
    const input = { name: '', age: 1, children: [{ name: '' }] };
    const snapshot = structuredClone(input);
    await convert(z.object({ name: z.string().min(1), age: z.number(), children: z.array(z.object({ name: z.string().min(1) })) }), input);
    expect(input).toEqual(snapshot);
  });
});

describe('상한·재검증 재사용 (QA B3-1)', () => {
  /**
   * 큰 입력의 성능 회귀(O(n²))를 벽시계 대신 **일의 양**으로 검사한다 — 병렬 `pnpm test`의 CPU 경쟁에 흔들리지 않게(QA 0-5 B-web B-3).
   * 비용 = (읽은 issue 수) + (재검증 횟수 × 입력 크기). 상한이 지켜지면 입력이 커져도 입력 크기 × 50 이하다.
   * - 재검증(`validate`) 호출 ≤ MAX_FIELD_ERRORS: 상한이 깨지면 [null × 20000]에서 20000회 = O(n²)
   * - issues 원소 읽기 ≤ MAX_ISSUES_SCANNED: 중복 칸 건너뛰기가 전체 issue를 돌면 상한이 없다
   */
  function countingIssues(issues: readonly StandardIssue[]) {
    let reads = 0;
    const proxy = new Proxy(issues as StandardIssue[], {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    return { proxy, reads: () => reads };
  }

  /**
   * 재검증 횟수를 세는 스키마 래퍼. `vi.spyOn`은 결과(issue 2만 개짜리)를 모두 보관해 회귀 시 메모리가 터지므로 쓰지 않는다.
   * 상한을 넘으면 즉시 던져(변환기는 "필수"로 처리) 회귀가 있어도 테스트가 빨리 끝나고 횟수 검사로 실패한다.
   */
  function countingSchema(schema: StandardSchema) {
    let calls = 0;
    const counted: StandardSchema = {
      '~standard': {
        ...schema['~standard'],
        validate: (value: unknown) => {
          calls += 1;
          if (calls > MAX_FIELD_ERRORS) throw new Error('재검증 상한 초과');
          return schema['~standard'].validate(value);
        },
      },
    };
    return { schema: counted, calls: () => calls };
  }

  it('[null × 20000](약 100KB) — fieldErrors 50개, 재검증 정확히 50회, issue 읽기 상한 (시간 대신 작업량)', async () => {
    const Tags = z.object({ tags: z.array(z.string()) });
    const input = { tags: Array.from({ length: 20_000 }, () => null) };
    const result = await Tags['~standard'].validate(input);
    expect(result.issues).toHaveLength(20_000);
    const schema = countingSchema(Tags);
    const issues = countingIssues(result.issues!);
    const errors = await issuesToFieldErrors(issues.proxy, { schema: schema.schema, input });
    expect(errors).toHaveLength(MAX_FIELD_ERRORS);
    expect(errors[0]).toMatchObject({ field: 'tags.0', code: 'REQUIRED' });
    // 칸마다 한 번(새 칸을 넣을 때만) — 50을 넘으면 입력 크기에 비례해 늘어난 것
    expect(schema.calls()).toBe(MAX_FIELD_ERRORS);
    expect(issues.reads()).toBeLessThanOrEqual(MAX_ISSUES_SCANNED);
  });

  it('같은 칸 issue 20000개 — 읽기는 MAX_ISSUES_SCANNED에서 멈추고 재검증은 1회', async () => {
    const Name = z.object({ name: z.string() });
    const one = (await Name['~standard'].validate({ name: null })).issues![0]!;
    const schema = countingSchema(Name);
    const issues = countingIssues(Array.from({ length: 20_000 }, () => one));
    const errors = await issuesToFieldErrors(issues.proxy, { schema: schema.schema, input: { name: null } });
    expect(errors).toEqual([expect.objectContaining({ field: 'name', code: 'REQUIRED' })]);
    expect(schema.calls()).toBe(1);
    expect(issues.reads()).toBeLessThanOrEqual(MAX_ISSUES_SCANNED);
  });

  it('서로 다른 칸이 많아도 fieldErrors는 50개까지', async () => {
    const shape = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`f${i}`, z.string()]));
    const schema = z.object(shape);
    const errors = await convert(schema, {});
    expect(errors).toHaveLength(MAX_FIELD_ERRORS);
    expect(errors[0]!.field).toBe('f0');
  });

  // QA R1-1: 배열 원소마다 필수 여부가 다를 수 있다 — 원소 순서와 무관하게 칸마다 판정
  describe('원소별로 필수 여부가 다른 배열 (QA R1-1 실측 4케이스)', () => {
    const Item = z.discriminatedUnion('type', [
      z.object({ type: z.literal('a'), x: z.string() }),
      z.object({ type: z.literal('b'), x: z.string().optional() }),
    ]);
    const Items = z.object({ items: z.array(Item) });
    const Rows = z.object({
      rows: z.array(
        z
          .object({ kind: z.enum(['A', 'B']), memo: z.string().regex(/^\S+$/).optional() })
          .superRefine((row, ctx) => {
            if (row.kind === 'B' && row.memo === undefined) {
              ctx.addIssue({ code: 'custom', path: ['memo'], message: 'B는 메모 필수' });
            }
          }),
      ),
    });

    it('discriminatedUnion 원소: a의 null은 REQUIRED, b(선택)의 null은 INVALID_TYPE', async () => {
      const errors = await convert(Items, { items: [{ type: 'a', x: null }, { type: 'b', x: null }] });
      expect(codes(errors)).toEqual({ 'items.0.x': 'REQUIRED', 'items.1.x': 'INVALID_TYPE' });
    });

    it('원소별 superRefine: A(선택)의 빈 문자열은 INVALID_FORMAT, B(필수)는 REQUIRED', async () => {
      const errors = await convert(Rows, { rows: [{ kind: 'A', memo: '' }, { kind: 'B', memo: '' }] });
      expect(codes(errors)).toEqual({ 'rows.0.memo': 'INVALID_FORMAT', 'rows.1.memo': 'REQUIRED' });
    });

    it('같은 스키마, 순서를 바꿔도 칸마다 같은 판정', async () => {
      const errors = await convert(Rows, { rows: [{ kind: 'B', memo: '' }, { kind: 'A', memo: '' }] });
      expect(codes(errors)).toEqual({ 'rows.0.memo': 'REQUIRED', 'rows.1.memo': 'INVALID_FORMAT' });
    });

    it('튜플 [필수, 선택]의 빈 문자열: t.0 REQUIRED, t.1 INVALID_FORMAT', async () => {
      const T = z.object({ t: z.tuple([z.string().min(1), z.string().min(1).optional()]) });
      expect(codes(await convert(T, { t: ['', ''] }))).toEqual({ 't.0': 'REQUIRED', 't.1': 'INVALID_FORMAT' });
    });
  });

  it('재검증 중 스키마가 예외를 던지면 필수로 본다 — 400 유지 (QA B3-4)', async () => {
    const schema = z.object({ s: z.preprocess((v) => (v as string).trim(), z.string().min(1)) });
    expect(codes(await convert(schema, { s: '' }))).toEqual({ s: 'REQUIRED' });
  });

  it('프로토타입 속성 이름의 칸이 빠지면 REQUIRED (agy 6)', async () => {
    const schema = z.object({ toString: z.string(), valueOf: z.number() });
    expect(codes(await convert(schema, {}))).toEqual({ toString: 'REQUIRED', valueOf: 'REQUIRED' });
  });
});

describe('경로 헬퍼', () => {
  it('fieldName', () => {
    expect(fieldName(['children', 1, 'name'])).toBe('children.1.name');
    expect(fieldName([], 'id')).toBe('id');
    expect(fieldName([])).toBe('');
  });

  it('valueAtPath — 자체 속성만, 중간이 객체가 아니면 undefined', () => {
    expect(valueAtPath({ a: [{ b: 1 }] }, ['a', 0, 'b'])).toBe(1);
    expect(valueAtPath({}, ['toString'])).toBeUndefined();
    expect(valueAtPath({ a: [1] }, ['a', 'length'])).toBe(1); // 배열 length는 자체 속성
    expect(valueAtPath({ a: 'x' }, ['a', 'b'])).toBeUndefined();
    expect(valueAtPath('v', [])).toBe('v');
  });

  it('withoutPath — 경로 위 컨테이너만 복사', () => {
    const input = { a: { b: 1, c: 2 }, d: [1, 2] };
    expect(withoutPath(input, ['a', 'b'])).toEqual({ a: { c: 2 }, d: [1, 2] });
    expect(withoutPath(input, ['d', 1])).toEqual({ a: { b: 1, c: 2 }, d: [1, undefined] });
    expect(withoutPath(input, [])).toBeUndefined();
    expect(input).toEqual({ a: { b: 1, c: 2 }, d: [1, 2] });
  });
});
