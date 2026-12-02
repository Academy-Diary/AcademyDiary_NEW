/**
 * 학원 단위로 막힌 전체 화면 상태 (L-S5·L-S6·L-S9). 들어갈 수 있는 학원이면 첫 화면으로 보낸다.
 * `?screen=`이 있으면 그 버튼의 L-D1 전체 화면(왼쪽 위 [뒤로])을 보인다.
 */
import { canEnterWebAcademy, isAdmin, queryKeys } from '@academy/app-core';
import { SessionState } from '@academy/shared';
import { createFileRoute, redirect, useNavigate, useRouter } from '@tanstack/react-router';
import { z } from 'zod';

import { requireSession } from '../app/guards.ts';
import { useAppContext, useSession } from '../hooks/useAppContext.ts';
import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { FIRST_PAGE } from '../nav/menu-config.ts';
import { preparingScreens, PreparingScreenIdSchema } from '../nav/preparing.ts';
import { PreparingState } from '../states/PreparingState.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';
import { StatusScreen } from '../states/StatusScreens.tsx';

const SearchSchema = z.object({
  screen: PreparingScreenIdSchema.optional().catch(undefined),
});

export const Route = createFileRoute('/status')({
  validateSearch: SearchSchema,
  beforeLoad: async ({ context }) => {
    const session = await requireSession(context);
    if (canEnterWebAcademy(session)) throw redirect({ to: '/', replace: true });
    if (isAdmin(session) && session.state === SessionState.NO_ACADEMY) {
      throw redirect({ to: FIRST_PAGE.ADMIN, replace: true });
    }
  },
  errorComponent: FullPageRouteError,
  component: StatusPage,
});

function StatusPage() {
  const session = useSession();
  const { screen } = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const { queryClient } = useAppContext();

  if (screen) {
    const target = preparingScreens[screen];
    return (
      <FullPageLayout
        userName={session.user.name}
        onBack={() => void navigate({ to: '/status', search: {} })}
      >
        <PreparingState name={target.name} phase={target.phase} headingLevel={1} />
      </FullPageLayout>
    );
  }

  return (
    <FullPageLayout userName={session.user.name}>
      <StatusScreen
        session={session}
        onRefresh={async () => {
          // [새로고침]: 세션을 다시 받는다 → 들어갈 수 있게 됐으면 beforeLoad가 첫 화면으로
          await queryClient.invalidateQueries({ queryKey: queryKeys.session() });
          await router.invalidate();
        }}
        onPreparing={(id) => void navigate({ to: '/status', search: { screen: id } })}
      />
    </FullPageLayout>
  );
}
