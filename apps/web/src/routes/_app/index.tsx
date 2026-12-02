import { sessionQueryOptions } from '@academy/app-core';
import { createFileRoute, redirect } from '@tanstack/react-router';

import { firstPageFor } from '../../app/guards.ts';

/** `/` → 역할별 첫 화면 (원장 구성원 · 강사 출석) */
export const Route = createFileRoute('/_app/')({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions(context.api));
    throw redirect({ to: firstPageFor(session), replace: true });
  },
});
