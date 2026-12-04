/** 테스트용 가짜 API — app-core 시나리오(모바일)를 그대로 쓴다 */
import {
  createMockHandlers,
  DEFAULT_MOBILE_SCENARIO,
  mobileScenarios,
  type MobileScenarioName,
  type MockScenario,
} from '@academy/app-core/mocks';
import { setupServer } from 'msw/node';

let scenario: MockScenario = mobileScenarios[DEFAULT_MOBILE_SCENARIO];

export const mockServer = setupServer(...createMockHandlers({ getScenario: () => scenario }));

export function setMockScenario(name: MobileScenarioName | MockScenario): void {
  scenario = typeof name === 'string' ? mobileScenarios[name] : name;
}

export function resetMockScenario(): void {
  scenario = mobileScenarios[DEFAULT_MOBILE_SCENARIO];
}
