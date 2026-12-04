import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import optimizeLocales from '@react-aria/optimize-locales-plugin';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** 글꼴(Pretendard, OFL 1.1) 라이선스 전문을 배포물(dist)에 함께 넣는다 (design-system 4.1, OFL 조건 2) */
function fontLicense(): Plugin {
  const require = createRequire(import.meta.url);
  return {
    name: 'academy-font-license',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'LICENSE-Pretendard.txt',
        source: readFileSync(require.resolve('@academy/ui/LICENSE-Pretendard.txt'), 'utf8'),
      });
    },
  };
}

/** MSW 서비스 워커(public/)는 개발용 — 운영 빌드(dist)에서 지운다 (mock 모드 빌드는 남김) */
function dropMockWorker(mode: string): Plugin {
  let outDir = '';
  return {
    name: 'academy-drop-mock-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (mode === 'mock' || !outDir) return;
      rmSync(resolve(outDir, 'mockServiceWorker.js'), { force: true });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    // 파일 기반 경로(src/routes → routeTree.gen.ts) + 경로별 코드 분할 (웹과 같은 설정)
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      quoteStyle: 'single',
      routeFileIgnorePattern: '\\.(test|module)\\.',
    }),
    // React Aria의 ko-KR 외 로캘 문자열을 번들에서 뺀다 (frontend-stack Q7)
    { ...optimizeLocales.vite({ locales: ['ko-KR'] }), enforce: 'pre' },
    react(),
    fontLicense(),
    dropMockWorker(mode),
  ],
  server: {
    port: 5174,
    strictPort: true,
    // host: true → 같은 네트워크의 실기기/에뮬레이터 웹뷰에서 접속 가능
    host: true,
    // 개발 중 API는 같은 출처로 (0-5 Q1): /api → localhost:3000, Origin은 바꾸지 않는다
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
    },
  },
}));
