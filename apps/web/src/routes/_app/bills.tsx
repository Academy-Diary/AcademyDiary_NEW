import { createFileRoute } from '@tanstack/react-router';

import { academyMenuGuard } from '../../app/guards.ts';
import { AcademyMenuPage } from '../../app/menu-page.tsx';

export const Route = createFileRoute('/_app/bills')({
  beforeLoad: academyMenuGuard('bills'),
  component: () => <AcademyMenuPage id="bills" />,
});
