/**
 * 로그인 자리 — 로그인 화면은 1-1(AU-M1) → L-D1.
 * 사용 중 로그인이 만료돼 온 경우(`?reason=expired`)에만 L-S8 배너 (시작 단계 실패는 배너 없음).
 */
import { Banner } from '@academy/ui';
import { createFileRoute } from '@tanstack/react-router';
import { Info } from 'lucide-react';
import { z } from 'zod';

import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { LOGIN_PREPARING } from '../nav/preparing.ts';
import { PreparingState } from '../states/PreparingState.tsx';
import { FullPageRouteError } from '../states/RouteErrorState.tsx';

const SearchSchema = z.object({
  reason: z.literal('expired').optional().catch(undefined),
});

export const Route = createFileRoute('/login')({
  validateSearch: SearchSchema,
  // 로그인 화면은 전체 화면 틀 — 1-1 M2에서 beforeLoad(시작·판정)가 생겨도 시작 오류가 전체 화면으로 (QA C1-3 I-1)
  errorComponent: FullPageRouteError,
  component: LoginPage,
});

function LoginPage() {
  const { reason } = Route.useSearch();
  return (
    <FullPageLayout
      banner={
        reason === 'expired' ? (
          <Banner tone="info" icon={<Info />} live="status">
            로그인이 만료됐어요. 다시 로그인해 주세요.
          </Banner>
        ) : undefined
      }
    >
      <PreparingState name={LOGIN_PREPARING.name} phase={LOGIN_PREPARING.phase} headingLevel={1} />
    </FullPageLayout>
  );
}
