import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: './',
    // 테스트는 src 밖(test/)에 둔다 → tsc 빌드 산출물(dist)에 테스트가 섞이지 않는다
    include: ['test/**/*.spec.ts'],
  },
});
