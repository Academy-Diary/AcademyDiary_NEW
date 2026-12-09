/** 테스트용 가짜 API — app-core 시나리오(웹)를 그대로 쓴다 */
import {
  createMockAuthState,
  createMockHandlers,
  DEFAULT_WEB_SCENARIO,
  webScenarios,
  type MockScenario,
  type WebScenarioName,
} from '@academy/app-core/mocks';
import { setupServer } from 'msw/node';

let scenario: MockScenario = webScenarios[DEFAULT_WEB_SCENARIO];
/** 가짜 서버의 로그인 상태 — 시나리오를 고를 때·테스트가 끝날 때 비워, 앞 테스트의 전환·로그아웃이 남지 않게 */
const mockAuthState = createMockAuthState();

export const mockServer = setupServer(
  ...createMockHandlers({ getScenario: () => scenario, state: mockAuthState }),
);

export function setMockScenario(name: WebScenarioName | MockScenario): void {
  scenario = typeof name === 'string' ? webScenarios[name] : name;
  mockAuthState.reset();
}

export function resetMockScenario(): void {
  scenario = webScenarios[DEFAULT_WEB_SCENARIO];
  mockAuthState.reset();
}
