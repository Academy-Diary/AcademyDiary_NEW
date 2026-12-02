/**
 * 리뷰 1회차 회귀 테스트 (QA B-1·B-2·B-4·B-12·B-13·B-15, agy#3)
 * — 시작 오류 전체 화면 틀, 재발급 403, 웹 역할 아닌 READY, 사용 중 만료(L-S8), 403 학원 상태 → /status
 */
import { queryKeys } from '@academy/app-core';
import { webSessions } from '@academy/app-core/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { mockServer, setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';

function errorJson(status: number, code: string, requestId = 'req-test-0001') {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId },
    { status, headers: { 'X-Request-Id': requestId } },
  );
}

/** 사용 중 API 호출을 흉내 내는 경로 */
function probe(response: () => Response) {
  mockServer.use(http.get('*/api/v1/probe', response));
}

describe('시작 단계 오류는 전체 화면 틀 (B-1)', () => {
  it.each(['refresh-error', 'offline'] as const)('%s → 위 막대·main·h1', async (name) => {
    setMockScenario(name);
    renderApp('/members');
    const main = await screen.findByRole('main');
    expect(within(main).getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByText('아카데미 다이어리')).toBeInTheDocument();
    // 사이드 내비 없음
    expect(screen.queryByRole('navigation', { name: '메뉴' })).not.toBeInTheDocument();
  });

  it('/status·/admin 시작 오류도 전체 화면', async () => {
    setMockScenario('refresh-error');
    renderApp('/admin/academies');
    const main = await screen.findByRole('main');
    expect(
      within(main).getByRole('heading', {
        level: 1,
        name: '일시적인 문제로 화면을 불러오지 못했어요',
      }),
    ).toBeInTheDocument();
  });
});

describe('재발급 403 (B-2, design-system 7.15.2)', () => {
  it.each(['CSRF_REJECTED', 'FORBIDDEN'])(
    '앱 시작 재발급 403 %s → 로그인 화면, 배너 없음, L-S4 아님',
    async (code) => {
      mockServer.use(http.post('*/api/v1/auth/refresh', () => errorJson(403, code)));
      const { history } = renderApp('/members');
      expect(
        await screen.findByText('로그인 화면은 Phase 1-1에서 만들 예정이에요.'),
      ).toBeInTheDocument();
      expect(history.location.pathname).toBe('/login');
      expect(
        screen.queryByText('로그인이 만료됐어요. 다시 로그인해 주세요.'),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('이 화면을 볼 수 있는 권한이 없어요')).not.toBeInTheDocument();
    },
  );
});

describe('READY인데 웹 역할이 아님 (B-4)', () => {
  it('학부모 역할이면 리다이렉트 반복 없이 L-S9', async () => {
    const base = webSessions.chiefReady;
    setMockScenario({
      refresh: 'ok',
      session: 'ok',
      data: {
        ...base,
        activeAcademy: base.activeAcademy && { ...base.activeAcademy, role: 'PARENT' },
      },
    });
    const { history } = renderApp('/members');
    expect(
      await screen.findByRole('heading', { level: 1, name: '웹에서 이용할 수 있는 학원이 없어요' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
  });
});

describe('사용 중 오류 연결 (B-15)', () => {
  it('사용 중 401 → 재발급 401 → 캐시 비움 + /login?reason=expired + L-S8 배너', async () => {
    const { context, history } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    probe(() => errorJson(401, 'AUTH_TOKEN_EXPIRED'));
    setMockScenario('signed-out');
    await context.api.get('/probe').catch(() => undefined);
    expect(
      await screen.findByText('로그인이 만료됐어요. 다시 로그인해 주세요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(context.queryClient.getQueryData(queryKeys.session())).toBeUndefined();
  });

  it('사용 중 403 학원 상태 → 세션 재조회 → /status (L-S6c)', async () => {
    const { context, history } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    // 세 요청의 403이 한꺼번에 돌아오게 붙잡아 둔다
    let arrived = 0;
    let releaseAll: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      releaseAll = resolve;
    });
    mockServer.use(
      http.get('*/api/v1/probe', async () => {
        arrived += 1;
        if (arrived === 3) releaseAll();
        await gate;
        return errorJson(403, 'ACADEMY_SUSPENDED');
      }),
    );
    setMockScenario('chief-suspended');
    // 동시에 여러 요청이 403이어도 재조회는 한 번 (agy#3)
    let sessionCalls = 0;
    mockServer.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/auth/session')) sessionCalls += 1;
    });
    await Promise.all([1, 2, 3].map(() => context.api.get('/probe').catch(() => undefined)));
    expect(
      await screen.findByRole('heading', { level: 1, name: '이용이 정지된 학원이에요' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
    expect(sessionCalls).toBe(1);
    mockServer.events.removeAllListeners();
  });

  it('403 학원 상태 뒤 세션 재조회가 실패하면 옛 세션으로 머물지 않고 L-S3a (agy#3)', async () => {
    const { context } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    probe(() => errorJson(403, 'ACADEMY_SUSPENDED'));
    setMockScenario('session-error');
    await context.api.get('/probe').catch(() => undefined);
    // 5xx는 쿼리가 1번 재시도(약 1초)한 뒤 오류 화면
    await waitFor(
      () =>
        expect(
          screen.getByRole('heading', {
            level: 1,
            name: '일시적인 문제로 화면을 불러오지 못했어요',
          }),
        ).toBeInTheDocument(),
      { timeout: 6000 },
    );
    expect(screen.queryByRole('heading', { level: 1, name: '구성원' })).not.toBeInTheDocument();
    // 전체 화면 틀 (사이드 내비 없음)
    expect(screen.queryByRole('navigation', { name: '메뉴' })).not.toBeInTheDocument();
  });
});

describe('운영자 영역 (B-13)', () => {
  it('운영자가 아니면 beforeLoad에서 막혀 전체 화면 L-S4 (자식 경로 로드 안 함)', async () => {
    renderApp('/admin/academies');
    const main = await screen.findByRole('main');
    expect(
      within(main).getByRole('heading', { level: 1, name: '이 화면을 볼 수 있는 권한이 없어요' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('운영자 모드')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '학원 승인' })).not.toBeInTheDocument();
  });
});

describe('콘텐츠 영역 상태 화면 제목 (B-12)', () => {
  it('강사가 원장 전용 경로 → L-S4 제목이 h1', async () => {
    setMockScenario('teacher-ready');
    renderApp('/bills');
    expect(
      await screen.findByRole('heading', { level: 1, name: '이 화면을 볼 수 있는 권한이 없어요' }),
    ).toBeInTheDocument();
  });
});
