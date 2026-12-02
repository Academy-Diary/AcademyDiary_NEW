import { createFileRoute } from '@tanstack/react-router';

import { academyMenuGuard } from '../../app/guards.ts';
import { AcademyMenuPage } from '../../app/menu-page.tsx';

export const Route = createFileRoute('/_app/attendance')({
  beforeLoad: academyMenuGuard('attendance'),
  component: () => <AcademyMenuPage id="attendance" />,
});
