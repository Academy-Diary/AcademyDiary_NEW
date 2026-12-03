// MSW 시나리오가 세션 스키마를 통과하는지 (개발 서버·테스트 픽스처가 깨지지 않게)
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SessionSchema } from '../auth/contracts.js';
import { cookieTransport } from '../auth/transport.js';
import { fetchSession } from '../auth/session.js';
import { createApiClient } from '../http/client.js';
import { noLockRunner } from '../http/web-locks.js';
import { mobileSessions } from './fixtures/mobile-session.js';
import { webSessions } from './fixtures/session.js';
import { createMockHandlers } from './handlers.js';
import { webScenarios, type MockScenario } from './scenarios.js';

let scenario: MockScenario = webScenarios['chief-ready'];
const server = setupServer(...createMockHandlers({ getScenario: () => scenario }));
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

function api() {
  return createApiClient({
    baseUrl: 'http://app.test/api/v1',
    transport: cookieTransport,
    locks: noLockRunner,
  });
}

describe('MSW 픽스처', () => {
  it.each(Object.entries(webSessions))('%s 세션은 스키마를 통과한다', (_name, session) => {
    expect(SessionSchema.parse(session)).toEqual(session);
  });

  it.each(Object.entries(mobileSessions))(
    '모바일 %s 세션은 스키마를 통과한다',
    (_name, session) => {
      expect(SessionSchema.parse(session)).toEqual(session);
    },
  );

  it('정상 시나리오: 시작 재발급 → 세션', async () => {
    scenario = webScenarios['teacher-ready'];
    const client = api();
    await expect(client.start()).resolves.toEqual({ status: 'signed-in' });
    await expect(fetchSession(client)).resolves.toEqual(webSessions.teacherReady);
  });

  it('signed-out 시나리오: 시작 재발급 401 → 배너 없이 로그인', async () => {
    scenario = webScenarios['signed-out'];
    await expect(api().start()).resolves.toEqual({
      status: 'signed-out',
      showExpiredBanner: false,
    });
  });

  it.each(['session-invalid', 'session-html'] as const)(
    '%s 시나리오: 세션 응답 형식 오류',
    async (name) => {
      scenario = webScenarios[name];
      const client = api();
      await client.start();
      await expect(fetchSession(client)).rejects.toMatchObject({ invalidResponse: true });
    },
  );

  it('session-error 시나리오: 500 + 요청 ID', async () => {
    scenario = webScenarios['session-error'];
    const client = api();
    await client.start();
    const error = await fetchSession(client).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
    expect((error as { requestId: string }).requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});
