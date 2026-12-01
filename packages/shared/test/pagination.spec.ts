import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  CursorQuerySchema,
  DEFAULT_PAGE_SIZE,
  IdParamSchema,
  MAX_CURSOR_LENGTH,
  MAX_PAGE_SIZE,
  PageQuerySchema,
  cursorPageSchema,
  listSchema,
  pageSchema,
} from '../src/api/common/index.js';

describe('PageQuerySchema (쿼리 문자열 입력)', () => {
  it('기본값 page=1, size=20', () => {
    expect(PageQuerySchema.parse({})).toEqual({ page: 1, size: DEFAULT_PAGE_SIZE });
  });
  it('문자열을 숫자로 바꾼다', () => {
    expect(PageQuerySchema.parse({ page: '3', size: '100' })).toEqual({ page: 3, size: 100 });
  });
  it.each([
    [{ page: '0' }],
    [{ page: '-1' }],
    [{ page: '1.5' }],
    [{ page: 'abc' }],
    [{ page: '' }],
    [{ size: '0' }],
    [{ size: String(MAX_PAGE_SIZE + 1) }],
    [{ size: 'ten' }],
  ])('범위·형식 밖이면 거부 %o', (query) => {
    expect(PageQuerySchema.safeParse(query).success).toBe(false);
  });
  it('모르는 쿼리 파라미터는 버린다 (strip)', () => {
    expect(PageQuerySchema.parse({ page: '2', foo: 'bar' })).toEqual({ page: 2, size: DEFAULT_PAGE_SIZE });
  });
  it('안전 정수 범위 밖 page는 issue 1개', () => {
    const result = PageQuerySchema.safeParse({ page: '9007199254740992' });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.path).toEqual(['page']);
  });
  it('size 오류 문구는 한국어', () => {
    const result = PageQuerySchema.safeParse({ size: '101' });
    expect(result.error?.issues[0]?.message).toBe('한 번에 1~100개까지 볼 수 있어요.');
    expect(result.error?.issues[0]?.path).toEqual(['size']);
  });
});

describe('CursorQuerySchema', () => {
  it('처음 요청은 cursor 없음', () => {
    expect(CursorQuerySchema.parse({})).toEqual({ size: DEFAULT_PAGE_SIZE });
  });
  it('cursor 문자열을 그대로 둔다', () => {
    expect(CursorQuerySchema.parse({ cursor: 'eyJpZCI6MTIzfQ', size: '10' })).toEqual({
      cursor: 'eyJpZCI6MTIzfQ',
      size: 10,
    });
  });
  it('base64url 문자 500자까지 통과', () => {
    expect(CursorQuerySchema.safeParse({ cursor: 'Az09_-'.repeat(83) + 'ab' }).success).toBe(true);
    expect(CursorQuerySchema.safeParse({ cursor: 'a'.repeat(MAX_CURSOR_LENGTH) }).success).toBe(true);
  });
  it.each([
    ['빈 문자열', ''],
    ['공백만', '   '],
    ['앞뒤 공백', ' eyJpZCI6MTIzfQ '],
    ['제어문자', 'eyJp\u0000ZCI6'],
    ['줄바꿈', 'eyJp\nZCI6'],
    ['base64 패딩', 'eyJpZCI6MTIzfQ=='],
    ['base64 +/', 'ab+cd/ef'],
    ['한글', '커서'],
  ])('형식 밖이면 한국어 문구로 거부: %s', (_label, cursor) => {
    const result = CursorQuerySchema.safeParse({ cursor });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]?.message).toBe('목록 위치 정보가 올바르지 않아요.');
  });
  it('501자는 issue 1개(길이)만, 한국어 문구', () => {
    const tooLong = CursorQuerySchema.safeParse({ cursor: 'a'.repeat(MAX_CURSOR_LENGTH + 1) });
    expect(tooLong.error?.issues).toHaveLength(1);
    expect(tooLong.error?.issues[0]?.message).toBe('목록 위치 정보가 올바르지 않아요.');
    const tooLongWithSpace = CursorQuerySchema.safeParse({ cursor: ' '.repeat(MAX_CURSOR_LENGTH + 1) });
    expect(tooLongWithSpace.error?.issues).toHaveLength(1);
  });
  it('배열(?cursor=a&cursor=b)도 한국어 문구로 거부', () => {
    const result = CursorQuerySchema.safeParse({ cursor: ['a', 'b'] });
    expect(result.error?.issues[0]?.message).toBe('목록 위치 정보가 올바르지 않아요.');
  });
});

describe('목록 응답 스키마', () => {
  const Item = z.object({ id: z.number() });

  it('pageSchema: 스키마에 없는 필드는 버린다', () => {
    const parsed = pageSchema(Item).parse({
      items: [{ id: 1, passwordHash: 'x' }],
      page: { page: 1, size: 20, totalItems: 1, totalPages: 1 },
    });
    expect(parsed).toEqual({ items: [{ id: 1 }], page: { page: 1, size: 20, totalItems: 1, totalPages: 1 } });
  });
  it('cursorPageSchema: 끝이면 nextCursor null, 키 누락은 거부', () => {
    expect(cursorPageSchema(Item).parse({ items: [], nextCursor: null })).toEqual({ items: [], nextCursor: null });
    expect(cursorPageSchema(Item).safeParse({ items: [] }).success).toBe(false);
  });
  it('listSchema: 배열 그대로는 거부 (항상 객체)', () => {
    expect(listSchema(Item).parse({ items: [{ id: 2 }] })).toEqual({ items: [{ id: 2 }] });
    expect(listSchema(Item).safeParse([{ id: 2 }]).success).toBe(false);
  });
});

describe('IdParamSchema (경로 변수)', () => {
  it('양의 정수 문자열을 숫자로', () => {
    expect(IdParamSchema.parse('31')).toBe(31);
  });
  it.each(['0', '-1', '1.5', 'abc', '', '1e3x', '9007199254740992'])('거부: %s — issue는 1개', (value) => {
    const result = IdParamSchema.safeParse(value);
    expect(result.success).toBe(false);
    // 같은 칸에 fieldErrors가 중복되지 않도록 issue 1개 (QA B-2)
    expect(result.error?.issues).toHaveLength(1);
  });
});
