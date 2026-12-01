/**
 * 페이지네이션 (00-common 9장).
 * - 오프셋(기본): `page`(1부터, 기본 1) · `size`(기본 20, 최대 100) → `{ items, page: { page, size, totalItems, totalPages } }`
 * - 커서(시간순 누적 목록): `cursor` · `size` → `{ items, nextCursor }` (끝이면 null). 커서는 불투명 문자열
 * - 전체 반환(작은 목록): `{ items }`
 * 목록 응답은 배열을 바로 돌려주지 않고 항상 객체다.
 */
import { z } from 'zod';

import { positiveIntParam } from './params.js';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

// 십진수 숫자열·양의 안전 정수만 (사용자 결정 D-1, params.ts)
const pageNumber = positiveIntParam({ message: '페이지 번호가 올바르지 않아요.' });
const pageSize = positiveIntParam({ message: `한 번에 1~${MAX_PAGE_SIZE}개까지 볼 수 있어요.`, max: MAX_PAGE_SIZE });

/** 오프셋 목록 쿼리. 엔드포인트별 필터·정렬은 `.extend()`로 붙인다 */
export const PageQuerySchema = z.object({
  page: pageNumber.default(1),
  size: pageSize.default(DEFAULT_PAGE_SIZE),
});
export type PageQuery = z.infer<typeof PageQuerySchema>;

/** 커서 최대 길이 (00-common 9.3) */
export const MAX_CURSOR_LENGTH = 500;
const CURSOR_ERROR = '목록 위치 정보가 올바르지 않아요.';

/**
 * 커서 목록 쿼리. 처음 요청은 cursor 없음.
 * 커서는 서버가 만든 base64url 불투명 문자열(00-common 9.3) → 형식은 `[A-Za-z0-9_-]` 1~500자만 받는다(공백·제어문자·패딩 `=` 거부).
 * 내용 해석·검증(잘못되면 400)은 서버가 한다.
 */
export const CursorQuerySchema = z.object({
  cursor: z
    .string({ error: CURSOR_ERROR })
    .max(MAX_CURSOR_LENGTH, { error: CURSOR_ERROR, abort: true }) // 길이 초과면 문자 검사를 건너뛴다(같은 칸 issue 1개)
    .regex(/^[A-Za-z0-9_-]+$/, { error: CURSOR_ERROR })
    .optional(),
  size: pageSize.default(DEFAULT_PAGE_SIZE),
});
export type CursorQuery = z.infer<typeof CursorQuerySchema>;

export const PageInfoSchema = z.object({
  page: z.number().int(),
  size: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
});
export type PageInfo = z.infer<typeof PageInfoSchema>;

/** 오프셋 목록 응답 스키마 — `pageSchema(LectureSchema)` */
export const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), page: PageInfoSchema });

/** 커서 목록 응답 스키마 — 더 없으면 `nextCursor: null` */
export const cursorPageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

/** 페이지네이션 없는 작은 목록 응답 스키마 */
export const listSchema = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });

export interface Page<T> {
  items: T[];
  page: PageInfo;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ListResponse<T> {
  items: T[];
}
