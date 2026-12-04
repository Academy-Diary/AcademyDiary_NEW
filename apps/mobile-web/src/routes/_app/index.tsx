import { sessionQueryOptions } from '@academy/app-core';
import { createFileRoute, redirect } from '@tanstack/react-router';

import { firstPageFor } from '../../app/guards.ts';

/** `/` → 첫 탭 (학부모·학생 모두 출석) */
export const Route = createFileRoute('/_app/')({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions(context.api));
    throw redirect({ to: firstPageFor(session), replace: true });
  },
});
