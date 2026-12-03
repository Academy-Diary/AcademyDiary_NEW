import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // 단위 테스트는 DB 없이 — 접속 URL을 닫힌 포트로 고정한다 (QA Q-12, test/setup/unit-env.ts)
    setupFiles: ['./test/setup/unit-env.ts'],
  },
});
