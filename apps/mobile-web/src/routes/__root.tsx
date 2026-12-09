import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';

import type { RouterContext } from '../app/context.ts';
import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { OfflineBanner } from '../layout/OfflineBanner.tsx';
import { NotFoundState } from '../states/CommonStates.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  // 없는 주소는 전체 화면 L-S3b. 시작 단계 오류는 `_app`·`/status`·`/login`이 각자 전체 화면으로 그린다 —
  // 루트 errorComponent는 루트 자체 오류용 방어(QA C1-3 I-1)
  errorComponent: FullPageRouteError,
  notFoundComponent: () => (
    <FullPageLayout>
      <NotFoundState />
    </FullPageLayout>
  ),
});

function RootLayout() {
  return (
    <>
      <OfflineBanner />
      <Outlet />
    </>
  );
}
