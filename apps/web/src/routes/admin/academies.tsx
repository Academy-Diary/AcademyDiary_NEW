import { createFileRoute } from '@tanstack/react-router';

import { AdminMenuPage } from '../../app/menu-page.tsx';

export const Route = createFileRoute('/admin/academies')({
  component: () => <AdminMenuPage id="academies" />,
});
