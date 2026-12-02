import { defineConfig } from 'vitest/config';

// HTTP·재발급·세션 로직은 DOM이 필요 없다 — Node 24 내장 fetch·AbortSignal·navigator.locks + MSW(node)
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
