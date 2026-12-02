import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// 경로 트리는 커밋된 src/routeTree.gen.ts를 쓴다(생성은 vite dev·build의 라우터 플러그인)
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
