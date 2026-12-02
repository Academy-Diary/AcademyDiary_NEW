import { createFileRoute, redirect } from '@tanstack/react-router';

import { FIRST_PAGE } from '../../nav/menu-config.ts';

/** `/admin` → 운영자 첫 화면(학원 승인) */
export const Route = createFileRoute('/admin/')({
  beforeLoad: () => {
    throw redirect({ to: FIRST_PAGE.ADMIN, replace: true });
  },
});
