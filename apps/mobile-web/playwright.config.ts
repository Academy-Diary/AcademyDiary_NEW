import { defineConfig, devices } from '@playwright/test';

/**
 * 모바일 웹 스모크 (0-5 계획 6장 5단계): MSW 개발 모드 서버를 띄우고 390 폭(chromium·webkit)에서 화면이 깨지지 않는지 본다.
 * 실행: `pnpm --filter @academy/mobile-web test:e2e`
 * (브라우저 설치 필요: `pnpm --filter @academy/mobile-web exec playwright install chromium webkit`)
 * `pnpm test`에는 포함하지 않는다(브라우저·서버 필요).
 */
const PORT = 5184;
const viewport = { width: 390, height: 844 };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport, hasTouch: true } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport, hasTouch: true } },
  ],
  webServer: {
    command: `vite --mode mock --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
