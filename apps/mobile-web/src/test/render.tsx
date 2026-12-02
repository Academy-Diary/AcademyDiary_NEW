// 테스트용 render: 앱 루트(main.tsx)와 같이 UiProvider product="mobile"로 감싼다
// (모바일 기본값 — 예: IconButton 툴팁 없음 — 이 테스트에도 그대로 적용되게)
import { UiProvider } from '@academy/ui';
import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';

function MobileProviders({ children }: { children: ReactNode }) {
  return <UiProvider product="mobile">{children}</UiProvider>;
}

export function renderMobile(
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>,
): RenderResult {
  return render(ui, { wrapper: MobileProviders, ...options });
}
