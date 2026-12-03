import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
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
      // 절대 경로 --outDir도 그대로 (path.resolve — QA B-9)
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
    // 파일 기반 경로(src/routes → routeTree.gen.ts) + 경로별 코드 분할 (frontend-stack 2.3). 테스트 파일은 경로가 아니다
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
    port: 5173,
    strictPort: true,
    // 개발 중 API는 같은 출처로 (0-5 Q1): /api → localhost:3000, Origin은 바꾸지 않는다
    proxy: {
      // xfwd: 실제 접속 주소를 X-Forwarded-For에 붙인다 → api(TRUST_PROXY=loopback)가 기기별로 로그인 실패를 센다 (01-auth 6.3 ☑️Q7)
      '/api': { target: 'http://localhost:3000', changeOrigin: false, xfwd: true },
    },
  },
}));
