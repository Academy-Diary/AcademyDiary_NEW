import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { I18nProvider } from 'react-aria-components';

/** 제품: 웹(원장·강사·운영자) / 모바일 웹(학부모·학생) — design-system 0장 */
export type UiProduct = 'web' | 'mobile';

interface UiConfig {
  product: UiProduct;
}

const UiContext = createContext<UiConfig>({ product: 'web' });

/** React Aria 로캘 — 기기·브라우저 언어와 무관하게 한국어 (숨은 닫기 버튼 이름·날짜 표시 등) */
export const UI_LOCALE = 'ko-KR';

/**
 * 제품별 동작 기본값을 정한다. CSS로 표현할 수 없는 차이만 여기서 정한다
 * (예: 툴팁은 웹 전용 — 7.17). 크기·글자 차이는 tokens-web.css / tokens-mobile.css.
 * React Aria 로캘을 ko-KR로 고정한다(RAC 기본값은 브라우저 언어 — PR A에서 확인, 앱은 ko-KR만 번들 — optimize-locales-plugin).
 * 앱 루트에 한 번 둔다. 없으면 'web'.
 */
export function UiProvider({ product, children }: { product: UiProduct; children: ReactNode }) {
  const value = useMemo(() => ({ product }), [product]);
  return (
    <I18nProvider locale={UI_LOCALE}>
      <UiContext.Provider value={value}>{children}</UiContext.Provider>
    </I18nProvider>
  );
}

export function useUiProduct(): UiProduct {
  return useContext(UiContext).product;
}
