// 테스트 공통 설정 (jsdom)
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// jsdom에 없는 브라우저 API 스텁 — RAC Sheet(IntersectionObserver·ResizeObserver)·reduced-motion 판정(matchMedia)
class StubObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const g = globalThis as Record<string, unknown>;
g.IntersectionObserver ??= StubObserver;
g.ResizeObserver ??= StubObserver;

// RAC Sheet는 스크롤로 열고 닫으며 'scrollend'를 기다린다. jsdom에는 scrollTo·scrollend가 없어
// 브라우저처럼 scrollTo 직후 scrollend를 보내는 스텁을 둔다.
if (typeof Element.prototype.scrollTo !== 'function' || !('onscrollend' in Element.prototype)) {
  Element.prototype.scrollTo = function scrollTo(this: Element) {
    setTimeout(() => this.dispatchEvent(new Event('scrollend')), 0);
  } as Element['scrollTo'];
}

if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
