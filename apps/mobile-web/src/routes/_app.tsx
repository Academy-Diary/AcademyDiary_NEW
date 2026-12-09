/** 탭 영역 (L-M1): 로그인 + 학부모·학생으로 들어갈 수 있는 학원이 있어야 한다. 아니면 /login·/status */
import { createFileRoute, Outlet } from '@tanstack/react-router';

import { assertAcademyReady, requireSession } from '../app/guards.ts';
import { AcademyLayout } from '../layout/AcademyLayout.tsx';
import { PageSkeleton } from '../states/PageSkeleton.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';

export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context }) => {
    const session = await requireSession(context);
    assertAcademyReady(session);
  },
  // 시작 단계(재발급·세션) 오류는 전체 화면. 탭 경로 안 오류는 기본(콘텐츠 영역 — router.tsx)
  errorComponent: FullPageRouteError,
  pendingComponent: () => (
    <AcademyLayout>
      <PageSkeleton />
    </AcademyLayout>
  ),
  component: () => (
    <AcademyLayout>
      <Outlet />
    </AcademyLayout>
  ),
});
