// @academy/app-core/mocks — 개발 서버(MSW 브라우저 모드)·테스트 전용. 운영 빌드에서는 불러오지 않는다.
export { createMockHandlers, MOCK_ACCESS_TOKEN, type MockHandlerOptions } from './handlers.js';
export {
  DEFAULT_WEB_SCENARIO,
  isWebScenarioName,
  webScenarios,
  type MockScenario,
  type WebScenarioName,
} from './scenarios.js';
export { webSessions, type WebSessionFixture } from './fixtures/session.js';
