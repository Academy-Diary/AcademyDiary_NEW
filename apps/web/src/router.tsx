import { createRouter, type RouterHistory } from '@tanstack/react-router';

import type { RouterContext } from './app/context.ts';
import { routeTree } from './routeTree.gen.ts';
import { PageSkeleton } from './states/PageSkeleton.tsx';
import { RouteErrorState } from './states/RouteErrorState.tsx';

/** 300ms 안에 끝나는 이동은 로딩을 보이지 않는다 (design-system 7.14) */
export const PENDING_MS = 300;

/** 웹 골격의 콘텐츠 스크롤 영역 (AppShell `.main`) */
export const MAIN_SCROLL_SELECTOR = '[data-scroll-container="main"]';

export function createAppRouter(context: RouterContext, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context,
    history,
    defaultPendingMs: PENDING_MS,
    defaultPendingMinMs: 500,
    defaultPendingComponent: PageSkeleton,
    defaultErrorComponent: RouteErrorState,
    scrollRestoration: true,
    // 웹 골격은 window가 아니라 콘텐츠 열(.main)이 스크롤한다 → 새 경로로 가면 맨 위, 뒤로 가면 복원 (QA B-7)
    scrollToTopSelectors: [MAIN_SCROLL_SELECTOR],
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
