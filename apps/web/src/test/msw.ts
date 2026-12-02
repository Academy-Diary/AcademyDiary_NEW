/** 테스트용 가짜 API — app-core 시나리오(웹)를 그대로 쓴다 */
import {
  createMockHandlers,
  DEFAULT_WEB_SCENARIO,
  webScenarios,
  type MockScenario,
  type WebScenarioName,
} from '@academy/app-core/mocks';
import { setupServer } from 'msw/node';

let scenario: MockScenario = webScenarios[DEFAULT_WEB_SCENARIO];

export const mockServer = setupServer(...createMockHandlers({ getScenario: () => scenario }));

export function setMockScenario(name: WebScenarioName | MockScenario): void {
  scenario = typeof name === 'string' ? webScenarios[name] : name;
}

export function resetMockScenario(): void {
  scenario = webScenarios[DEFAULT_WEB_SCENARIO];
}
