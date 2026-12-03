// MSW 시나리오가 shared 스키마를 통과하는지 (개발 서버·테스트 픽스처가 깨지지 않게)
import {
  AcademyStatus,
  MemberRole,
  MemberStatus,
  RefreshResponseSchema,
  SessionResponseSchema,
  SessionState,
  type SessionMembership,
} from '@academy/shared';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { cookieTransport } from '../auth/transport.js';
import { fetchSession } from '../auth/session.js';
import { createApiClient } from '../http/client.js';
import { noLockRunner } from '../http/web-locks.js';
import { mobileSessions } from './fixtures/mobile-session.js';
import { webSessions } from './fixtures/session.js';
import { createMockHandlers } from './handlers.js';
import { mobileScenarios, webScenarios, type MockScenario } from './scenarios.js';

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
    expect(SessionResponseSchema.parse(session)).toEqual(session);
  });

  it.each(Object.entries(mobileSessions))(
    '모바일 %s 세션은 스키마를 통과한다',
    (_name, session) => {
      expect(SessionResponseSchema.parse(session)).toEqual(session);
    },
  );

  const allSessions = [...Object.entries(webSessions), ...Object.entries(mobileSessions)];

  /** 01-auth 2.6 선택 가능 규칙 — 손으로 적은 픽스처 값이 규칙과 맞는지만 본다 */
  function expectedSelectable(m: SessionMembership): boolean {
    if (m.memberStatus !== MemberStatus.ACTIVE) return false;
    if (m.academyStatus === AcademyStatus.APPROVED) return true;
    return (
      m.role === MemberRole.CHIEF &&
      (m.academyStatus === AcademyStatus.PENDING || m.academyStatus === AcademyStatus.REJECTED)
    );
  }

  it.each(allSessions)('%s 소속의 selectable은 01-auth 2.6 규칙과 같다', (_name, session) => {
    for (const m of session.memberships) expect(m.selectable).toBe(expectedSelectable(m));
  });

  it.each(allSessions.filter(([, s]) => s.state === SessionState.MEMBERSHIP_INACTIVE))(
    '소속 해제 %s: 해제된 학원은 memberships에 없다 (LEFT는 목록 밖)',
    (_name, session) => {
      expect(session.activeAcademy?.memberStatus ?? MemberStatus.LEFT).toBe(MemberStatus.LEFT);
      const activeId = session.activeAcademy?.academyId;
      expect(session.memberships.some((m) => m.academyId === activeId)).toBe(false);
    },
  );

  it('소속 해제 시나리오: 학원명 있음 / activeAcademy null 두 가지가 웹·모바일에 모두 있다', () => {
    expect(webScenarios['teacher-inactive'].data?.activeAcademy?.academyName).toBe('별빛영어교실');
    expect(webScenarios['membership-inactive-null'].data?.activeAcademy).toBeNull();
    expect(mobileScenarios['parent-inactive'].data?.activeAcademy?.academyName).toBe(
      '다온수학학원',
    );
    expect(mobileScenarios['membership-inactive-null'].data?.activeAcademy).toBeNull();
  });

  it('재발급 응답은 shared 판별 유니온을 통과하고, 보낸 학원을 activeAcademyId로 돌려준다', async () => {
    scenario = webScenarios['chief-multi'];
    const post = (body: unknown) =>
      fetch('http://app.test/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());

    const cookie = RefreshResponseSchema.parse(await post({ academyId: 7 }));
    expect(cookie).toMatchObject({ refreshTransport: 'COOKIE', refreshToken: null });
    expect(cookie.activeAcademyId).toBe(7);

    const body = RefreshResponseSchema.parse(await post({ refreshToken: 'rt' }));
    expect(body.refreshTransport).toBe('BODY');
    expect(body.refreshToken).toMatch(/^mock-refresh-/);
    expect(body.activeAcademyId).toBe(3); // 보낸 학원 없음 → 시나리오 세션의 활성 학원

    // 소속 행이 없는 학원을 보내면 유지하지 않고 기본 학원 (01-auth 2.6) → 앱이 세션을 다시 받는 경우
    const moved = RefreshResponseSchema.parse(await post({ academyId: 999 }));
    expect(moved.activeAcademyId).toBe(3);
  });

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
