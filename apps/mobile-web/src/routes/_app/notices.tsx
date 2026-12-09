import { createFileRoute } from '@tanstack/react-router';

import { tabGuard } from '../../app/guards.ts';
import { TabPage } from '../../app/tab-page.tsx';

export const Route = createFileRoute('/_app/notices')({
  beforeLoad: tabGuard('notices'),
  component: () => <TabPage tab="notices" />,
});
