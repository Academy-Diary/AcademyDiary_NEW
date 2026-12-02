import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadFontStylesheet, UiProvider } from '@academy/ui';
// 디자인 토큰 → 제품별 토큰 → 기본 CSS 순서 (@academy/ui, design-system 3~5장)
import '@academy/ui/tokens.css';
import '@academy/ui/tokens-mobile.css';
import '@academy/ui/base.css';
// 글꼴 CSS는 앱 CSS와 분리해 렌더를 막지 않게 불러온다 (design-system 4.1)
import fontsHref from '@academy/ui/fonts.css?url';
import App from './App.tsx';

loadFontStylesheet(fontsHref);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiProvider product="mobile">
      <App />
    </UiProvider>
  </StrictMode>,
);
