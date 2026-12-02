/** 학원 영역 (L-W1): 로그인 + 들어갈 수 있는 학원이 있어야 한다. 아니면 /login·/status */
import { createFileRoute, Outlet } from '@tanstack/react-router';

import { assertAcademyReady, requireSession } from '../app/guards.ts';
import { AcademyLayout } from '../layout/AcademyLayout.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';

export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context }) => {
    const session = await requireSession(context);
    assertAcademyReady(session);
  },
  // 시작 단계(재발급·세션) 오류는 전체 화면 (QA B-1). 메뉴 경로 안 오류는 기본(콘텐츠 영역)
  errorComponent: FullPageRouteError,
  component: () => (
    <AcademyLayout>
      <Outlet />
    </AcademyLayout>
  ),
});
