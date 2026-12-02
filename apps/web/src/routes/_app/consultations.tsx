import { createFileRoute } from '@tanstack/react-router';

import { academyMenuGuard } from '../../app/guards.ts';
import { AcademyMenuPage } from '../../app/menu-page.tsx';

export const Route = createFileRoute('/_app/consultations')({
  beforeLoad: academyMenuGuard('consultations'),
  component: () => <AcademyMenuPage id="consultations" />,
});
