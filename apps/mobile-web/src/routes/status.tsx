/**
 * 학원 단위로 막힌 전체 화면 상태 (L-S5c·L-S6c·L-S6d·L-S9). 들어갈 수 있는 학원이면 첫 탭으로 보낸다.
 * `?screen=`이 있으면 그 버튼의 L-D1 전체 화면(왼쪽 위 [뒤로] — 00-layout 4장 L-D1 규칙)을 보인다.
 */
import { canEnterMobileAcademy, queryKeys } from '@academy/app-core';
import {
  createFileRoute,
  Navigate,
  redirect,
  useNavigate,
  useRouter,
} from '@tanstack/react-router';
import { z } from 'zod';

import { requireSession } from '../app/guards.ts';
import { useAppContext, useSession } from '../hooks/useAppContext.ts';
import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { preparingScreens, PreparingScreenIdSchema } from '../nav/preparing.ts';
import { PreparingState } from '../states/PreparingState.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';
import { StatusScreen } from '../states/StatusScreens.tsx';

const SearchSchema = z.object({
  // 모르는 값은 버리고 상태 화면을 보인다
  screen: PreparingScreenIdSchema.optional().catch(undefined),
});

export const Route = createFileRoute('/status')({
  validateSearch: SearchSchema,
  beforeLoad: async ({ context }) => {
    const session = await requireSession(context);
    if (canEnterMobileAcademy(session)) throw redirect({ to: '/', replace: true });
  },
  // 시작 단계(재발급·세션) 오류는 전체 화면 (L-S3a·L-S7)
  errorComponent: FullPageRouteError,
  component: StatusPage,
});

function StatusPage() {
  const session = useSession();
  const { screen } = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const { queryClient, auth } = useAppContext();

  // 세션 캐시가 들어갈 수 있는 상태(READY)로 바뀌었는데 아직 이 화면이면([새로고침] 직후 경로 이동 전 등)
  // 판정상 L-S9가 잠깐 보이므로 그리지 않고 첫 탭으로 보낸다
  if (canEnterMobileAcademy(session)) return <Navigate to="/" replace />;

  if (screen) {
    const target = preparingScreens[screen];
    return (
      // [뒤로]는 기록을 바꿔 끼운다 — 기기 뒤로가기로 L-D1이 다시 나오지 않게(QA C1-4 I-2)
      <FullPageLayout onBack={() => void navigate({ to: '/status', search: {}, replace: true })}>
        <PreparingState name={target.name} phase={target.phase} headingLevel={1} />
      </FullPageLayout>
    );
  }

  return (
    <FullPageLayout>
      <StatusScreen
        session={session}
        onRefresh={async () => {
          // [새로고침]: 세션을 다시 받는다 → 상태가 풀렸으면 beforeLoad 다시 검사와 위 <Navigate> 중
          // 먼저 끝나는 쪽이 첫 탭으로, 다른 상태면 그 화면으로(01-auth 3장)
          await queryClient.invalidateQueries({ queryKey: queryKeys.session() });
          // 로그인이 만료됐으면(401 → 재발급 실패) onSessionExpired가 이미 /login?reason=expired로 보냈으니 다시 검사하지 않는다.
          // 지금은 그 이동이 먼저 끝나 겹치지 않지만, 이동이 늦어지면 requireSession의 reason 없는 /login이 이길 수 있다(agy Gemini C1-4 #1)
          if (auth.isSignedIn()) await router.invalidate();
        }}
        onPreparing={(id) => void navigate({ to: '/status', search: { screen: id } })}
      />
    </FullPageLayout>
  );
}
