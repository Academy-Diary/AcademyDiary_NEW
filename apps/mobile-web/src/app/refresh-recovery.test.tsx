/**
 * 재발급 보강 콜백 회귀 테스트 (1-1 F1 — 웹 app/refresh-recovery.test.tsx와 같은 경우, C1-2 QA I-4)
 * — 사용 중 재발급 403 뒤 화면 이동(로그인 화면으로 가지 않음),
 *   재발급이 다른 활성 학원을 돌려줄 때 캐시 비움 + 세션 1번 재조회 + 다시 검사
 */
import { ActiveAcademyChangedError, RefreshRejectedError } from '@academy/app-core';
import { MOCK_ACCESS_TOKEN } from '@academy/app-core/mocks';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import { mockServer, setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';

function errorJson(status: number, code: string) {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId: 'req-test-0002' },
    { status, headers: { 'X-Request-Id': 'req-test-0002' } },
  );
}

afterEach(() => {
  mockServer.events.removeAllListeners();
});

describe('사용 중 재발급 403 (01-auth 2.8 — 로그아웃시키지 않음)', () => {
  it('거부 뒤 다른 탭으로 이동해도 로그인 화면으로 가지 않고, 다음 요청의 재발급이 성공하면 이어서 쓴다', async () => {
    const { context, history } = renderApp('/attendance');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');

    let reject = true;
    let expired = true;
    let refreshCalls = 0;
    mockServer.use(
      http.post('*/api/v1/auth/refresh', () => {
        refreshCalls += 1;
        if (reject) return errorJson(403, 'CSRF_REJECTED');
        expired = false;
        return undefined; // 기본 MSW 재발급 응답으로 넘김
      }),
      http.get('*/api/v1/probe', () =>
        expired ? errorJson(401, 'AUTH_TOKEN_EXPIRED') : HttpResponse.json({ ok: true }),
      ),
    );

    const error = await context.api.get('/probe').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RefreshRejectedError);

    await context.router.navigate({ to: '/notices' });
    expect(
      await screen.findByText('공지 화면은 Phase 6-1에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/notices');
    expect(
      screen.queryByText('로그인이 만료됐어요. 다시 로그인해 주세요.'),
    ).not.toBeInTheDocument();

    // 다음 요청: 만료 access를 먼저 보내지 않고 재발급부터 → 성공 → 원요청 1번 (거부 상태 풀림)
    reject = false;
    const order: string[] = [];
    mockServer.events.on('request:start', ({ request }) => {
      const path = new URL(request.url).pathname;
      if (path.endsWith('/auth/refresh')) order.push('refresh');
      if (path.endsWith('/probe')) order.push('probe');
    });
    await expect(context.api.get('/probe')).resolves.toEqual({ ok: true });
    expect(order).toEqual(['refresh', 'probe']);
    expect(refreshCalls).toBe(2);
    expect(history.location.pathname).toBe('/notices');
  });
});

describe('재발급이 다른 활성 학원을 돌려줌 (01-auth 2.3, Z-1·Z-2)', () => {
  it('원요청은 다시 보내지 않고 실패, 쿼리 캐시를 비우고 세션을 한 번 다시 받아 /status로 다시 검사한다', async () => {
    const { context, history } = renderApp('/attendance');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    context.queryClient.setQueryData(['academy', 3, 'old-data'], { academyId: 3 });

    let expired = true;
    let refreshBody: unknown = null;
    mockServer.use(
      http.post('*/api/v1/auth/refresh', async ({ request }) => {
        refreshBody = await request.json();
        expired = false;
        return HttpResponse.json({
          accessToken: MOCK_ACCESS_TOKEN,
          accessTokenExpiresAt: '2026-12-04T10:00:00.000Z',
          refreshTransport: 'COOKIE',
          refreshToken: null,
          refreshTokenExpiresAt: null,
          activeAcademyId: null,
        });
      }),
      http.get('*/api/v1/probe', () =>
        expired ? errorJson(401, 'AUTH_TOKEN_EXPIRED') : HttpResponse.json({ ok: true }),
      ),
    );
    setMockScenario('no-academy'); // 서버 기준: 이용할 학원 없음 (소속 행이 없어진 방어 경우)
    let sessionCalls = 0;
    let probeCalls = 0;
    mockServer.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/auth/session')) sessionCalls += 1;
      if (request.url.endsWith('/probe')) probeCalls += 1;
    });

    await expect(context.api.get('/probe')).rejects.toBeInstanceOf(ActiveAcademyChangedError);
    expect(probeCalls).toBe(1);
    expect(refreshBody).toEqual({ academyId: 3 });

    await waitFor(() => expect(history.location.pathname).toBe('/status'));
    expect(context.queryClient.getQueryData(['academy', 3, 'old-data'])).toBeUndefined();
    expect(sessionCalls).toBe(1);
  });
});
