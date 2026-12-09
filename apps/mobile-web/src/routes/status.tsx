/**
 * 학원 단위로 막힌 전체 화면 상태 자리. 들어갈 수 있는 학원이면 첫 탭으로 보낸다.
 * 🔧 임시(0-5 C1-2): 상태별 화면(L-S5c·L-S6c·L-S6d·L-S9)과 버튼은 C1-4 — 지금은 L-D1 자리 화면만.
 */
import { canEnterMobileAcademy } from '@academy/app-core';
import { createFileRoute, redirect } from '@tanstack/react-router';

import { requireSession } from '../app/guards.ts';
import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { STATUS_PREPARING } from '../nav/preparing.ts';
import { PreparingState } from '../states/PreparingState.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';

export const Route = createFileRoute('/status')({
  beforeLoad: async ({ context }) => {
    const session = await requireSession(context);
    if (canEnterMobileAcademy(session)) throw redirect({ to: '/', replace: true });
  },
  // 시작 단계(재발급·세션) 오류는 전체 화면 (L-S3a·L-S7)
  errorComponent: FullPageRouteError,
  component: StatusPage,
});

function StatusPage() {
  return (
    <FullPageLayout>
      <PreparingState
        name={STATUS_PREPARING.name}
        phase={STATUS_PREPARING.phase}
        headingLevel={1}
      />
    </FullPageLayout>
  );
}
