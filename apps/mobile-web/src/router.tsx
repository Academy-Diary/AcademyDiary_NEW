import { createRouter, type RouterHistory } from '@tanstack/react-router';

import type { RouterContext } from './app/context.ts';
import { routeTree } from './routeTree.gen.ts';
import { PageSkeleton } from './states/PageSkeleton.tsx';
import { RouteErrorState } from './states/RouteErrorState.tsx';

/** 300ms 안에 끝나는 이동은 로딩을 보이지 않는다 (design-system 7.14) */
export const PENDING_MS = 300;

export function createAppRouter(context: RouterContext, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context,
    history,
    defaultPendingMs: PENDING_MS,
    defaultPendingMinMs: 500,
    defaultPendingComponent: PageSkeleton,
    // 탭 경로 안 오류 → 콘텐츠 영역 상태 화면. 레이아웃 경로(`_app`·`/status`)·루트는 전체 화면(각 경로 errorComponent)
    defaultErrorComponent: RouteErrorState,
    // 모바일은 문서(window)가 스크롤한다. 탭별 마지막 화면·스크롤 기억(00-layout 3.5)은 C2
    scrollRestoration: true,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
  interface HistoryState {
    /** 상태 화면(/status)에서 연 L-D1 — [뒤로]는 기록을 되돌린다 (`routes/status.tsx`, tester C1-4 B-2) */
    fromStatusScreen?: true;
  }
}
