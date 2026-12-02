// 테스트 공통 설정 (jsdom): 브라우저 API 스텁 + MSW(node) 가짜 API
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { resetViewport } from './viewport.ts';
import { mockServer, resetMockScenario } from './msw.ts';

beforeAll(() => {
  // 정의하지 않은 요청이 나가면 테스트를 실패시킨다
  mockServer.listen({ onUnhandledFrame: 'error' });
});

afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  resetMockScenario();
  resetViewport();
  localStorage.clear();
  sessionStorage.clear();
});

afterAll(() => {
  mockServer.close();
});

// jsdom에 없는 브라우저 API 스텁 — RAC 오버레이(IntersectionObserver·ResizeObserver)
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

if (typeof Element.prototype.scrollTo !== 'function' || !('onscrollend' in Element.prototype)) {
  Element.prototype.scrollTo = function scrollTo(this: Element) {
    setTimeout(() => this.dispatchEvent(new Event('scrollend')), 0);
  } as Element['scrollTo'];
}
window.scrollTo = () => {};
