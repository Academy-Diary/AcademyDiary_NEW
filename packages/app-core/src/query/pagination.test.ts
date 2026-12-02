import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { cursorListQueryOptions } from './pagination.js';

describe('cursorListQueryOptions', () => {
  it('nextCursor로 다음 쪽을 부르고, null이면 멈춘다', async () => {
    const calls: (string | null)[] = [];
    const pages: Record<string, { items: number[]; nextCursor: string | null }> = {
      first: { items: [1, 2], nextCursor: 'c2' },
      c2: { items: [3], nextCursor: null },
    };
    const options = cursorListQueryOptions<number>({
      queryKey: ['test-list'],
      fetchPage: async (cursor) => {
        calls.push(cursor);
        return pages[cursor ?? 'first']!;
      },
    });
    const client = new QueryClient();
    const first = await client.fetchInfiniteQuery(options);
    expect(first.pages[0]?.items).toEqual([1, 2]);
    expect(options.getNextPageParam(first.pages[0]!, first.pages, null, first.pageParams)).toBe(
      'c2',
    );
    expect(options.getNextPageParam(pages.c2!, [], 'c2', [])).toBeUndefined();
    expect(options.getNextPageParam({ items: [], nextCursor: '' }, [], 'x', [])).toBeUndefined();
    expect(calls).toEqual([null]);
  });
});
