import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadFontStylesheet, UiProvider } from '@academy/ui';
// 디자인 토큰 → 제품별 토큰 → 기본 CSS 순서 (@academy/ui, design-system 3~5장)
import '@academy/ui/tokens.css';
import '@academy/ui/tokens-web.css';
import '@academy/ui/base.css';
// 글꼴 CSS는 앱 CSS와 분리해 렌더를 막지 않게 불러온다 (design-system 4.1)
import fontsHref from '@academy/ui/fonts.css?url';

import { App } from './app/App.tsx';
import { createAppContext } from './app/context.ts';

loadFontStylesheet(fontsHref);

async function main() {
  // 가짜 API는 `vite --mode mock`(dev:mock)에서만 — 운영 빌드에는 들어가지 않는다(동적 import + 상수 조건).
  // .env 파일 대신 모드 이름으로 판단한다(루트 .gitignore가 .env.*를 무시)
  if (import.meta.env.MODE === 'mock') {
    const { startMockWorker } = await import('./mocks/browser.ts');
    await startMockWorker();
  }
  const context = createAppContext();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <UiProvider product="web">
        <App context={context} />
      </UiProvider>
    </StrictMode>,
  );
}

void main();
