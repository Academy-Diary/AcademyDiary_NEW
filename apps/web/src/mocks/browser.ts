/**
 * 개발용 가짜 API (MSW 브라우저 모드, 0-5 Q7) — `vite --mode mock`(dev:mock)일 때만 동적으로 불러온다.
 * 시나리오: 주소 `?mock=<이름>` → sessionStorage에 기억 (새로고침해도 유지).
 */
import {
  createMockHandlers,
  DEFAULT_WEB_SCENARIO,
  isWebScenarioName,
  webScenarios,
  type WebScenarioName,
} from '@academy/app-core/mocks';
import { setupWorker } from 'msw/browser';

const STORAGE_KEY = 'academy-web.mock-scenario';

function currentScenario(): WebScenarioName {
  const fromUrl = new URLSearchParams(window.location.search).get('mock');
  if (fromUrl && isWebScenarioName(fromUrl)) {
    sessionStorage.setItem(STORAGE_KEY, fromUrl);
    return fromUrl;
  }
  const stored = sessionStorage.getItem(STORAGE_KEY);
  return stored && isWebScenarioName(stored) ? stored : DEFAULT_WEB_SCENARIO;
}

export async function startMockWorker(): Promise<void> {
  const name = currentScenario();
  const worker = setupWorker(...createMockHandlers({ getScenario: () => webScenarios[name] }));
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
  console.info(`[MSW] 가짜 API 시나리오: ${name}`);
}
