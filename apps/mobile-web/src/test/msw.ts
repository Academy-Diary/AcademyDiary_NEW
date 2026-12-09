/** 테스트용 가짜 API — app-core 시나리오(모바일)를 그대로 쓴다 */
import {
  createMockAuthState,
  createMockHandlers,
  DEFAULT_MOBILE_SCENARIO,
  mobileScenarios,
  type MobileScenarioName,
  type MockScenario,
} from '@academy/app-core/mocks';
import { setupServer } from 'msw/node';

let scenario: MockScenario = mobileScenarios[DEFAULT_MOBILE_SCENARIO];
/** 가짜 서버의 로그인 상태 — 시나리오를 고를 때·테스트가 끝날 때 비워, 앞 테스트의 전환·로그아웃이 남지 않게 */
const mockAuthState = createMockAuthState();

export const mockServer = setupServer(
  ...createMockHandlers({ getScenario: () => scenario, state: mockAuthState }),
);

export function setMockScenario(name: MobileScenarioName | MockScenario): void {
  scenario = typeof name === 'string' ? mobileScenarios[name] : name;
  mockAuthState.reset();
}

export function resetMockScenario(): void {
  scenario = mobileScenarios[DEFAULT_MOBILE_SCENARIO];
  mockAuthState.reset();
}
