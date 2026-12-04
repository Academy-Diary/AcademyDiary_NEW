/**
 * 시작 흐름 (00-common 17.1-3): 재발급 → 세션 → 진입 판정(01-auth 3장 모바일 열).
 * 오류 화면(L-S3a·L-S3b·L-S7) 테스트는 C1-3(공통 오류 화면과 함께).
 */
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { mockServer, setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';

const EXPIRED = '로그인이 만료됐어요. 다시 로그인해 주세요.';
const LOGIN_PREPARING = '로그인 화면은 Phase 1-1에서 만들 예정이에요.';
// 🔧 C1-2 임시: /status는 자리 화면만 (상태별 화면은 C1-4)
const STATUS_PREPARING = '학원 상태 안내 화면은 Phase 0-5에서 만들 예정이에요.';

function errorJson(status: number, code: string, requestId = 'req-test-0001') {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId },
    { status, headers: { 'X-Request-Id': requestId } },
  );
}

describe('시작 흐름', () => {
  it('학부모는 첫 탭 "출석"(L-D1)으로 간다', async () => {
    const { history } = renderApp('/');
    expect(
      await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/attendance');
    expect(screen.getByText('개발용')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: '이 화면은 준비 중이에요' }),
    ).toBeInTheDocument();
  });

  it('학생도 첫 탭 "출석" — 학생 출석은 Phase 3-1', async () => {
    setMockScenario('student-ready');
    const { history } = renderApp('/');
    expect(
      await screen.findByText('출석 화면은 Phase 3-1에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/attendance');
  });

  it('로그인 안 됨(시작 재발급 401) → 로그인 자리, 만료 배너 없음', async () => {
    setMockScenario('signed-out');
    const { history } = renderApp('/attendance');
    expect(await screen.findByText(LOGIN_PREPARING)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });

  it('로그인 화면 ?reason=expired → L-S8 배너', async () => {
    setMockScenario('signed-out');
    renderApp('/login?reason=expired');
    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
  });

  it('앱 시작 재발급 403 → 로그인 화면(배너 없음), L-S4 아님', async () => {
    mockServer.use(http.post('*/api/v1/auth/refresh', () => errorJson(403, 'CSRF_REJECTED')));
    const { history } = renderApp('/');
    expect(await screen.findByText(LOGIN_PREPARING)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });

  it.each(['no-academy', 'admin', 'wrong-role', 'student-consent'] as const)(
    '탭에 들어갈 수 없는 세션(%s) → /status (C1-2 자리 화면)',
    async (name) => {
      setMockScenario(name);
      const { history } = renderApp('/attendance');
      expect(await screen.findByText(STATUS_PREPARING)).toBeInTheDocument();
      expect(history.location.pathname).toBe('/status');
    },
  );

  it('들어갈 수 있는 세션으로 /status에 오면 첫 탭으로', async () => {
    const { history } = renderApp('/status');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    expect(history.location.pathname).toBe('/attendance');
  });
});

describe('사용 중 오류', () => {
  it('403 학원 상태 → 세션 재조회 → /status', async () => {
    const { context, history } = renderApp('/attendance');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    setMockScenario('parent-suspended');
    mockServer.use(http.get('*/api/v1/probe', () => errorJson(403, 'ACADEMY_SUSPENDED')));
    await context.api.get('/probe').catch(() => undefined);
    expect(await screen.findByText(STATUS_PREPARING)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
  });

  it('사용 중 401 → 재발급도 401 → 로그인 화면 + L-S8 배너', async () => {
    const { context, history } = renderApp('/attendance');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    setMockScenario('signed-out');
    mockServer.use(http.get('*/api/v1/probe', () => errorJson(401, 'AUTH_TOKEN_EXPIRED')));
    await context.api.get('/probe').catch(() => undefined);
    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
  });
});
