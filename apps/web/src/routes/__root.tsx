import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';

import type { RouterContext } from '../app/context.ts';
import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { OfflineBanner } from '../layout/OfflineBanner.tsx';
import { NotFoundState } from '../states/CommonStates.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  // 레이아웃 밖(시작 단계)에서 난 오류·없는 주소는 전체 화면으로 (L-S3a·L-S7·L-S3b)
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
