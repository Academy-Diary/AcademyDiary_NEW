/**
 * 1-1 F1 리뷰 회귀 테스트 (QA F1 O-1·O-2·Y-3, agy High)
 * — 사용 중 재발급 403 뒤 화면 이동(로그인 화면으로 가지 않음), 재발급이 다른 학원을 돌려줄 때 캐시 비움 + 세션 재조회
 */
import { ActiveAcademyChangedError, queryKeys, RefreshRejectedError } from '@academy/app-core';
import { MOCK_ACCESS_TOKEN } from '@academy/app-core/mocks';
import type { SessionResponse } from '@academy/shared';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { mockServer, setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';

function errorJson(status: number, code: string) {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId: 'req-test-0002' },
    { status, headers: { 'X-Request-Id': 'req-test-0002' } },
  );
}

describe('사용 중 재발급 403 (화면 2.8 — 로그아웃시키지 않음)', () => {
  it('거부 뒤 다른 메뉴로 이동해도 로그인 화면으로 가지 않고, 다음 요청의 재발급이 성공하면 이어서 쓴다', async () => {
    const { context, history } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });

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
    expect(await screen.findByRole('heading', { level: 1, name: '공지' })).toBeInTheDocument();
    expect(history.location.pathname).toBe('/notices');

    // 다음 요청: 재발급부터 → 성공 → 원요청 성공 (거부 상태 풀림)
    reject = false;
    await expect(context.api.get('/probe')).resolves.toEqual({ ok: true });
    expect(refreshCalls).toBe(2);
    expect(history.location.pathname).toBe('/notices');
  });
});

describe('재발급이 다른 활성 학원을 돌려줌 (01-auth 3.2, Z-1·Z-2)', () => {
  it('원요청은 다시 보내지 않고 실패, 쿼리 캐시를 비우고 세션을 한 번 다시 받는다', async () => {
    const { context } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    context.queryClient.setQueryData(['old-academy-data'], { academyId: 3 });

    let expired = true;
    let refreshBody: unknown = null;
    mockServer.use(
      http.post('*/api/v1/auth/refresh', async ({ request }) => {
        refreshBody = await request.json();
        expired = false;
        return HttpResponse.json({
          accessToken: MOCK_ACCESS_TOKEN,
          accessTokenExpiresAt: '2026-12-03T10:00:00.000Z',
          refreshTransport: 'COOKIE',
          refreshToken: null,
          refreshTokenExpiresAt: null,
          activeAcademyId: 7,
        });
      }),
      http.get('*/api/v1/probe', () =>
        expired ? errorJson(401, 'AUTH_TOKEN_EXPIRED') : HttpResponse.json({ ok: true }),
      ),
    );
    setMockScenario('teacher-ready'); // 서버 기준 활성 학원 7
    let sessionCalls = 0;
    let probeCalls = 0;
    mockServer.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/auth/session')) sessionCalls += 1;
      if (request.url.endsWith('/probe')) probeCalls += 1;
    });

    // Z-2(사용자 결정 2026-12-03): 학원이 바뀌면 새 학원 토큰으로 다시 보내지 않는다
    await expect(context.api.get('/probe')).rejects.toBeInstanceOf(ActiveAcademyChangedError);
    expect(probeCalls).toBe(1);
    expect(refreshBody).toEqual({ academyId: 3 });

    await waitFor(() =>
      expect(
        context.queryClient.getQueryData<SessionResponse>(queryKeys.session())?.activeAcademy
          ?.academyId,
      ).toBe(7),
    );
    expect(context.queryClient.getQueryData(['old-academy-data'])).toBeUndefined();
    expect(sessionCalls).toBe(1);
    mockServer.events.removeAllListeners();
  });
});
