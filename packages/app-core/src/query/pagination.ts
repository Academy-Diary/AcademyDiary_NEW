/**
 * 커서 목록(시간순 누적 — 알림 등) 무한 조회 옵션 (0-5 계획 4장 7, QA N-1).
 * 0-5에는 실제 목록이 없어 **시그니처만** 두고 1-2(알림)에서 처음 쓴다. 응답 타입은 shared `CursorPage`.
 */
import type { CursorPage } from '@academy/shared';
import { infiniteQueryOptions, type QueryKey } from '@tanstack/react-query';

export interface CursorListOptions<T> {
  queryKey: QueryKey;
  /** 한 쪽 가져오기 — cursor가 null이면 처음 */
  fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<CursorPage<T>>;
}

export function cursorListQueryOptions<T>({ queryKey, fetchPage }: CursorListOptions<T>) {
  return infiniteQueryOptions({
    queryKey,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    initialPageParam: null as string | null,
    // 서버가 null(끝)을 주거나 빈 문자열 등 잘못된 값을 주면 더 부르지 않는다
    getNextPageParam: (last) =>
      typeof last?.nextCursor === 'string' && last.nextCursor ? last.nextCursor : undefined,
  });
}
