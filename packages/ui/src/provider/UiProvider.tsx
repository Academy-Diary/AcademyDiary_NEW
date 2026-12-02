import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** 제품: 웹(원장·강사·운영자) / 모바일 웹(학부모·학생) — design-system 0장 */
export type UiProduct = 'web' | 'mobile';

interface UiConfig {
  product: UiProduct;
}

const UiContext = createContext<UiConfig>({ product: 'web' });

/**
 * 제품별 동작 기본값을 정한다. CSS로 표현할 수 없는 차이만 여기서 정한다
 * (예: 툴팁은 웹 전용 — 7.17). 크기·글자 차이는 tokens-web.css / tokens-mobile.css.
 * 앱 루트에 한 번 둔다. 없으면 'web'.
 */
export function UiProvider({ product, children }: { product: UiProduct; children: ReactNode }) {
  const value = useMemo(() => ({ product }), [product]);
  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUiProduct(): UiProduct {
  return useContext(UiContext).product;
}
