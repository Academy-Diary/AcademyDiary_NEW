import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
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

export default defineConfig({
  plugins: [react(), fontLicense()],
  // host: true → 같은 네트워크의 실기기/에뮬레이터 웹뷰에서 접속 가능
  server: { port: 5174, strictPort: true, host: true },
});
