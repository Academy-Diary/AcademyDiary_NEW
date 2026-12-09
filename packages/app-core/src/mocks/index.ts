// @academy/app-core/mocks — 개발 서버(MSW 브라우저 모드)·테스트 전용. 운영 빌드에서는 불러오지 않는다.
export {
  createMockAuthState,
  createMockHandlers,
  MOCK_ACCESS_TOKEN,
  type MockAuthState,
  type MockHandlerOptions,
} from './handlers.js';
export {
  DEFAULT_MOBILE_SCENARIO,
  DEFAULT_WEB_SCENARIO,
  IN_USE_ACCESS_TTL_MS,
  isMobileScenarioName,
  isWebScenarioName,
  mobileScenarios,
  webScenarios,
  type MobileScenarioName,
  type MockFailure,
  type MockLoginResult,
  type MockLogoutResult,
  type MockRefreshResult,
  type MockScenario,
  type MockSwitchResult,
  type WebScenarioName,
} from './scenarios.js';
export { webSessions, type WebSessionFixture } from './fixtures/session.js';
export { mobileSessions, type MobileSessionFixture } from './fixtures/mobile-session.js';
