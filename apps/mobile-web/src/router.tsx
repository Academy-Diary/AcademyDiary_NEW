import { createRouter, type RouterHistory } from '@tanstack/react-router';

import type { RouterContext } from './app/context.ts';
import { routeTree } from './routeTree.gen.ts';
import { PageSkeleton } from './states/PageSkeleton.tsx';

/** 300ms 안에 끝나는 이동은 로딩을 보이지 않는다 (design-system 7.14) */
export const PENDING_MS = 300;

// 🔧 임시(0-5 C1-2): 경로 오류 화면(L-S3a·L-S3b·L-S4·L-S7)은 C1-3 — 그때까지 TanStack Router 기본 오류 화면
export function createAppRouter(context: RouterContext, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context,
    history,
    defaultPendingMs: PENDING_MS,
    defaultPendingMinMs: 500,
    defaultPendingComponent: PageSkeleton,
    // 모바일은 문서(window)가 스크롤한다. 탭별 마지막 화면·스크롤 기억(00-layout 3.5)은 C2
    scrollRestoration: true,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
