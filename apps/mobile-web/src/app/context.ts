/**
 * 앱 전역 객체 조립: API 클라이언트(재발급) + QueryClient + 라우터 (웹 apps/web/src/app/context.ts와 같은 구조).
 * - 재발급은 지금 쿠키(COOKIE) 방식만 — 셸 안 BODY(secureStore) 방식은 1-1 M1에서 isInShell()로 고른다
 * - 사용 중 로그인을 잃으면: 캐시 비움 → 로그인 화면(사용 중이었으면 L-S8 배너)
 * - 403 학원 상태 코드: 세션을 다시 받아 라우터를 다시 검사 → 전체 화면 상태(/status)
 * - 재발급이 다른 활성 학원을 돌려줌(01-auth 3.2): 학원 전환처럼 쿼리 캐시를 비우고 세션을 다시 받아 다시 검사
 *   (옛 학원 데이터가 새 학원 화면에 보이지 않게 — 웹과 같음, PM 결정 Z-1)
 * - 사용 중 재발급 403 거부 배너(01-auth 2.8, `onRefreshRejected`)는 1-1 M3 — 지금은 원요청 실패 표시만(로그아웃하지 않음)
 */
import {
  cookieTransport,
  createApiClient,
  createAppQueryClient,
  queryKeys,
  sessionQueryOptions,
  type ApiClient,
} from '@academy/app-core';
import type { SessionResponse } from '@academy/shared';
import type { QueryClient } from '@tanstack/react-query';

import { createAppRouter, type AppRouter } from '../router.tsx';
import { createAuthController, type AuthController } from './auth.ts';

export interface RouterContext {
  queryClient: QueryClient;
  api: ApiClient;
  auth: AuthController;
}

export interface AppContextOptions {
  /** 테스트에서 절대 주소를 쓰기 위해 (기본 `/api/v1` — Vite 프록시) */
  baseUrl?: string;
  /** 테스트용 메모리 기록 */
  history?: Parameters<typeof createAppRouter>[1];
}

export interface AppContext extends RouterContext {
  router: AppRouter;
}

export function createAppContext(options: AppContextOptions = {}): AppContext {
  const queryClient = createAppQueryClient();
  let router: AppRouter | null = null;

  const api = createApiClient({
    baseUrl: options.baseUrl,
    transport: cookieTransport,
    getActiveAcademyId: () =>
      queryClient.getQueryData<SessionResponse>(queryKeys.session())?.activeAcademy?.academyId ??
      null,
    onSessionExpired: ({ showExpiredBanner }) => {
      queryClient.clear();
      void router?.navigate({
        to: '/login',
        search: showExpiredBanner ? { reason: 'expired' } : {},
        replace: true,
      });
    },
    onAcademyStateError: () => {
      void refetchSessionOnce();
    },
    onActiveAcademyChanged: () => {
      queryClient.clear();
      void refetchSessionOnce();
    },
  });

  /**
   * 403 학원 상태 → 세션 재조회 (동시에 여러 요청이 403이어도 한 번만 — 웹 agy#3).
   * 성공: 새 세션으로 경로를 다시 검사 → /status.
   * 실패: 옛(READY) 세션으로 다시 검사하지 않도록 캐시에서 지운 뒤 다시 검사 → 경로가 세션을 새로 받다가 실패하면 L-S3a·L-S7.
   */
  let sessionRefetch: Promise<void> | null = null;
  function refetchSessionOnce(): Promise<void> {
    sessionRefetch ??= queryClient
      .fetchQuery({ ...sessionQueryOptions(api), staleTime: 0 })
      .then(
        () => undefined,
        () => queryClient.removeQueries({ queryKey: queryKeys.session() }),
      )
      .then(() => router?.invalidate())
      .finally(() => {
        sessionRefetch = null;
      });
    return sessionRefetch;
  }
  const auth = createAuthController(api);
  router = createAppRouter({ queryClient, api, auth }, options.history);
  return { queryClient, api, auth, router };
}
