import { sessionQueryOptions } from '@academy/app-core';
import type { SessionResponse } from '@academy/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';

import type { RouterContext } from '../app/context.ts';

/** 라우터 루트 컨텍스트 (api·queryClient·auth) */
export function useAppContext(): RouterContext {
  return useRouteContext({ from: '__root__' });
}

/**
 * 현재 세션 (경로 beforeLoad에서 이미 받아 둔 값 — 기다리지 않는다).
 * 캐시가 바뀌면(새로고침·403 학원 상태 재조회) 다시 그린다.
 */
export function useSession(): SessionResponse {
  const { api } = useAppContext();
  return useSuspenseQuery(sessionQueryOptions(api)).data;
}
