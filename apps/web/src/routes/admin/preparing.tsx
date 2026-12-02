/** 운영자 영역 내 계정 메뉴의 아직 없는 기능 → 콘텐츠 영역 L-D1 */
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { PageHeader } from '../../layout/PageHeader.tsx';
import { preparingScreens, PreparingScreenIdSchema } from '../../nav/preparing.ts';
import { NotFoundState } from '../../states/CommonStates.tsx';
import { PreparingState } from '../../states/PreparingState.tsx';

const SearchSchema = z.object({
  screen: PreparingScreenIdSchema.optional().catch(undefined),
});

export const Route = createFileRoute('/admin/preparing')({
  validateSearch: SearchSchema,
  component: AdminPreparingPage,
});

function AdminPreparingPage() {
  const { screen } = Route.useSearch();
  if (!screen) return <NotFoundState />;
  const target = preparingScreens[screen];
  return (
    <>
      <PageHeader title={target.name} />
      <PreparingState name={target.name} phase={target.phase} />
    </>
  );
}
