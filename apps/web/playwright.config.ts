import { defineConfig, devices } from '@playwright/test';

/**
 * 웹 스모크 (0-5 계획 6장 4단계): MSW 개발 모드 서버를 띄우고 1280·768·360 폭에서 화면이 깨지지 않는지 본다.
 * 실행: `pnpm --filter @academy/web test:e2e` (브라우저 설치 필요: `pnpm --filter @academy/web exec playwright install chromium`)
 * `pnpm test`에는 포함하지 않는다(브라우저·서버 필요).
 */
const PORT = 5183;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `vite --mode mock --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
