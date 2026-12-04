import { createFileRoute } from '@tanstack/react-router';

import { TabPage } from '../../app/tab-page.tsx';

// 출석은 학부모·학생 모두 쓰는 첫 탭이다. 탭별 권한 검사(L-S4)와 나머지 탭 경로는 C1-3
export const Route = createFileRoute('/_app/attendance')({
  component: () => <TabPage tab="attendance" />,
});
