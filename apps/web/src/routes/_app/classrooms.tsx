import { createFileRoute } from '@tanstack/react-router';

import { academyMenuGuard } from '../../app/guards.ts';
import { AcademyMenuPage } from '../../app/menu-page.tsx';

export const Route = createFileRoute('/_app/classrooms')({
  beforeLoad: academyMenuGuard('classrooms'),
  component: () => <AcademyMenuPage id="classrooms" />,
});
