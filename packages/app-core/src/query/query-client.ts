/**
 * QueryClient 기본값 (0-5 계획 4장 "Query 기본값", frontend-stack 3.3).
 * - 재시도: 5xx·시간 초과인 조회(GET)만 1회. 4xx·네트워크 오류·응답 형식 오류는 재시도하지 않는다(에러 화면이 늦어지지 않게).
 *   네트워크 오류는 온라인 복귀 때 refetchOnReconnect로 다시 받는다(L-S7).
 * - 변경(mutation)은 자동 재시도하지 않는다(두 번 실행 위험).
 * - 창 포커스·온라인 복귀 때 다시 받는다. 셸 `app.resumed`는 mobile-web이 focusManager에 연결한다(PR C).
 */
import { QueryClient } from '@tanstack/react-query';

import { isRetryableError } from '../http/errors.js';

export const QUERY_RETRY_COUNT = 1;

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return failureCount < QUERY_RETRY_COUNT && isRetryableError(error);
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetryQuery,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
