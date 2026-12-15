// 인증 MSW 시나리오 — 학원 전환(01-auth 3.3)·잘못된 데이터(1-1 계획 6.1)
import { SessionResponseSchema, type SessionMembership } from '@academy/shared';
import { getResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { login, switchAcademy } from '../auth/actions.js';
import { fetchSession } from '../auth/session.js';
import { NetworkError, TimeoutError } from '../http/errors.js';
import {
  api,
  call,
  credentials,
  expectErrorBody,
  gatedRequest,
  hangingApi,
  pick,
  plainRequest,
} from '../test/mock-server.js';
import { mobileSessions } from './fixtures/mobile-session.js';
import { webSessions } from './fixtures/session.js';
import { createMockHandlers, MOCK_ACCESS_TOKEN } from './handlers.js';
import {
  mobileScenarios,
  webScenarios,
  type MockScenario,
  type WebScenarioName,
} from './scenarios.js';

async function signedIn(next: WebScenarioName | MockScenario) {
  pick(next);
  const client = api();
  await client.start();
  return client;
}

/** 원장 본인 학원 (선택 가능 — 01-auth 2.6 원장 예외) */
function ownAcademy(academyId: number, academyStatus: 'PENDING' | 'REJECTED'): SessionMembership {
  return {
    academyId,
    academyName: `원장학원${academyId}`,
    academyStatus,
    memberId: 100 + academyId,
    role: 'CHIEF',
    memberStatus: 'ACTIVE',
    selectable: true,
  };
}

describe('학원 전환 (01-auth 3.3, 화면 4.3)', () => {
  it('선택 가능한 강사 학원 → 활성 학원이 바뀌고(appliedAt은 원장만), 다음 세션 조회도 그 학원', async () => {
    const client = await signedIn('chief-multi');
    const next = await switchAcademy(client, 7);
    expect(next).toMatchObject({
      state: 'READY',
      activeAcademy: { academyId: 7, role: 'TEACHER', appliedAt: null, rejectReason: null },
    });
    await expect(fetchSession(client)).resolves.toEqual(next);
  });

  it.each([
    [21, 'PENDING', 'ACADEMY_PENDING', null],
    [22, 'REJECTED', 'ACADEMY_REJECTED', '사업자 정보와 학원 이름이 일치하지 않아요.'],
  ] as const)(
    '원장 본인 학원 %i(%s) → 전환되고 state %s',
    async (academyId, status, state, rejectReason) => {
      const data = webSessions.chiefMulti;
      const own = { ...data, memberships: [...data.memberships, ownAcademy(academyId, status)] };
      const client = await signedIn({ refresh: 'ok', session: 'ok', data: own });
      await expect(switchAcademy(client, academyId)).resolves.toMatchObject({
        state,
        activeAcademy: { academyId, role: 'CHIEF', appliedAt: expect.any(String), rejectReason },
      });
    },
  );

  it('동의 대기 학생(MOBILE)은 다른 학원으로 전환해도 CONSENT_PENDING (01-auth 2.4 1순위)', async () => {
    const data = mobileSessions.studentConsent;
    const other = { ...data.memberships[0]!, academyId: 15, memberId: 150 };
    const client = await signedIn({
      refresh: 'ok',
      session: 'ok',
      data: { ...data, memberships: [...data.memberships, other] },
    });
    await expect(switchAcademy(client, 15)).resolves.toMatchObject({
      state: 'CONSENT_PENDING',
      activeAcademy: { academyId: 15 },
    });
  });

  it.each(['chief-rejected', 'chief-reapplied', 'chief-approved'] as const)(
    '%s: 지금 학원으로 다시 전환하면(멱등) 사유·재신청일·승인 확인이 그대로',
    async (name) => {
      const before = webScenarios[name].data!;
      const client = await signedIn(name);
      await expect(switchAcademy(client, before.activeAcademy!.academyId)).resolves.toEqual(before);
    },
  );

  it('서버처럼 판정: 선택 불가 409, 목록 밖 404 (5.3 문구)', async () => {
    const client = await signedIn('chief-multi');
    await expect(switchAcademy(client, 9)).rejects.toMatchObject({
      status: 409,
      code: 'ACADEMY_NOT_SELECTABLE',
    });
    await expect(switchAcademy(client, 999)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    const raw = await call('/auth/switch-academy', {
      body: { academyId: 11 },
      token: MOCK_ACCESS_TOKEN,
    });
    await expectErrorBody(raw, 409, 'ACADEMY_NOT_SELECTABLE');
  });

  it.each([
    ['switch-not-found', 404, 'NOT_FOUND'],
    ['switch-not-selectable', 409, 'ACADEMY_NOT_SELECTABLE'],
    ['switch-error', 500, 'INTERNAL_ERROR'],
  ] as const)('%s → 선택 가능한 학원이어도 %i %s', async (name, status, code) => {
    const client = await signedIn(name);
    await expect(switchAcademy(client, 7)).rejects.toMatchObject({ status, code });
    const raw = await call('/auth/switch-academy', {
      body: { academyId: 7 },
      token: MOCK_ACCESS_TOKEN,
    });
    await expectErrorBody(raw, status, code);
  });

  it('switch-offline → NetworkError, switch-timeout → TimeoutError', async () => {
    await expect(switchAcademy(await signedIn('switch-offline'), 7)).rejects.toBeInstanceOf(
      NetworkError,
    );
    // 응답 없는 전환만 짧은 시간 초과로 (QA Y-1)
    await expect(
      switchAcademy(hangingApi(await signedIn('switch-timeout')), 7),
    ).rejects.toBeInstanceOf(TimeoutError);
  });

  it('전환 뒤 새로고침(새 클라이언트)해도 전환한 학원', async () => {
    await switchAcademy(await signedIn('chief-multi'), 7);
    const reloaded = api();
    await reloaded.start();
    await expect(fetchSession(reloaded)).resolves.toMatchObject({
      activeAcademy: { academyId: 7 },
    });
  });

  it('전환 본문을 읽는 사이 로그아웃이 끝나면 로그아웃이 이긴다 — 그 뒤 재발급 401 (QA F2c Y-1)', async () => {
    const handlers = createMockHandlers({ getScenario: () => webScenarios['chief-multi'] });
    const run = (request: Request) => getResponse(handlers, request);
    await run(plainRequest('/auth/refresh', { body: {} })); // 로그인 상태
    const switching = gatedRequest('/auth/switch-academy', {
      body: { academyId: 7 },
      token: MOCK_ACCESS_TOKEN,
    });
    const pending = run(switching.request); // 본문을 기다리며 멈춤
    expect((await run(plainRequest('/auth/logout', { body: {} })))?.status).toBe(204);
    switching.open();
    await expectErrorBody((await pending)!, 401, 'AUTH_SESSION_REVOKED');
    const refresh = await run(plainRequest('/auth/refresh', { body: {} }));
    await expectErrorBody(refresh!, 401, 'AUTH_REFRESH_INVALID');
  });
});

describe('잘못된 데이터 (1-1 계획 6.1)', () => {
  it.each(['selectable-missing', 'state-unknown'] as const)(
    '%s 본문은 스키마를 통과하지 않는다',
    (name) => {
      expect(SessionResponseSchema.safeParse(webScenarios[name].rawSession).success).toBe(false);
      expect(SessionResponseSchema.safeParse(mobileScenarios[name].rawSession).success).toBe(false);
    },
  );

  it.each(['memberships-empty', 'academy-name-empty', 'academy-name-long'] as const)(
    '%s: 스키마는 통과한다 (화면이 깨지지 않는지는 앱에서)',
    async (name) => {
      const client = await signedIn(name);
      await expect(fetchSession(client)).resolves.toEqual(webScenarios[name].data);
    },
  );

  it.each(['selectable-missing', 'state-unknown'] as const)(
    '%s → 세션 형식 오류(L-S3a)',
    async (name) => {
      const client = await signedIn(name);
      await expect(fetchSession(client)).rejects.toMatchObject({ invalidResponse: true });
    },
  );

  it('login-retry-after-invalid → 429, retryAfterSeconds null', async () => {
    pick('login-retry-after-invalid');
    await expect(login(api(), credentials)).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: null,
    });
  });

  it('login-empty-body → 응답 형식 오류', async () => {
    pick('login-empty-body');
    await expect(login(api(), credentials)).rejects.toMatchObject({ invalidResponse: true });
  });

  it('switch-session-invalid → 응답 형식 오류, 토큰을 발급하지 않고 가짜 서버 상태는 그대로', async () => {
    const client = await signedIn('switch-session-invalid');
    await expect(switchAcademy(client, 7)).rejects.toMatchObject({ invalidResponse: true });
    await expect(fetchSession(client)).resolves.toEqual(webSessions.chiefMulti);
    const raw = await call('/auth/switch-academy', {
      body: { academyId: 7 },
      token: MOCK_ACCESS_TOKEN,
    });
    // 발급 함수(issueAccess)를 거치지 않은 리터럴 토큰
    await expect(raw.json()).resolves.toMatchObject({ accessToken: 'mock-invalid-session-token' });
  });
});
