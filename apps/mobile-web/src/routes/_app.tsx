/** 탭 영역 (L-M1): 로그인 + 학부모·학생으로 들어갈 수 있는 학원이 있어야 한다. 아니면 /login·/status */
import { createFileRoute, Outlet } from '@tanstack/react-router';

import { assertAcademyReady, requireSession } from '../app/guards.ts';
import { AcademyLayout } from '../layout/AcademyLayout.tsx';
import { PageSkeleton } from '../states/PageSkeleton.tsx';

export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context }) => {
    const session = await requireSession(context);
    assertAcademyReady(session);
  },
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
