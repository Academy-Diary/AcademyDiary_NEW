import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';

import type { RouterContext } from '../app/context.ts';

// 🔧 임시(0-5 C1-2): 시작 단계 오류(L-S3a·L-S7)·없는 주소(L-S3b) 전체 화면과 L-S7 오프라인 배너는 C1-3
export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
});
