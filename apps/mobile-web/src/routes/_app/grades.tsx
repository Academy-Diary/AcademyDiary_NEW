import { createFileRoute } from '@tanstack/react-router';

import { tabGuard } from '../../app/guards.ts';
import { TabPage } from '../../app/tab-page.tsx';

export const Route = createFileRoute('/_app/grades')({
  beforeLoad: tabGuard('grades'),
  component: () => <TabPage tab="grades" />,
});
