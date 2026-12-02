/**
 * 운영자 영역 (L-W3, 00-layout 2.5): 위 "운영자 모드" 띠 + 운영자 메뉴.
 * 운영자가 아니면 beforeLoad에서 막고 전체 화면 L-S4 (운영자 골격을 비운영자에게 보일 수 없음 — D-4, 1-1에서 확정).
 */
import { createFileRoute, Outlet } from '@tanstack/react-router';

import { assertAdmin, requireSession } from '../app/guards.ts';
import { useSession } from '../hooks/useAppContext.ts';
import { AppShell } from '../layout/AppShell.tsx';
import { adminMenu, adminMenuOrder } from '../nav/menu-config.ts';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';

export const Route = createFileRoute('/admin')({
  beforeLoad: async ({ context }) => {
    const session = await requireSession(context);
    assertAdmin(session);
  },
  errorComponent: FullPageRouteError,
  component: AdminLayout,
});

function AdminLayout() {
  const session = useSession();
  return (
    <AppShell
      session={session}
      area="admin"
      sections={[{ title: null, items: adminMenuOrder.map((id) => adminMenu[id]) }]}
      footer={null}
      role={null}
    >
      <Outlet />
    </AppShell>
  );
}
