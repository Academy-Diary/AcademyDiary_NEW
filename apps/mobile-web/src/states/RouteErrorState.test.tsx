/**
 * 경로 오류 분기 (00-common 6장) — 시작 흐름으로 만들기 어려운 오류(서버 403·404·시간 초과·네트워크·재발급 거부·학원 바뀜)를
 * 작은 라우터의 경로 loader에서 던져 확인한다 (앱 경로는 건드리지 않음).
 */
import {
  ActiveAcademyChangedError,
  ApiError,
  NetworkError,
  RefreshRejectedError,
  TimeoutError,
  type ApiErrorCode,
} from '@academy/app-core';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderMobile } from '../test/render.tsx';
import { RouteErrorState } from './RouteErrorState.tsx';

function renderRouteError(error: unknown) {
  const rootRoute = createRootRoute();
  const page = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: () => {
      throw error;
    },
    errorComponent: RouteErrorState,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    // RouteErrorState의 [다시 시도]가 쓰는 auth.reset만 둔다
    context: { auth: { reset: vi.fn() } } as never,
  });
  renderMobile(<RouterProvider router={router} />);
}

function apiError(status: number, code: ApiErrorCode, requestId: string | null = null) {
  return new ApiError({ status, code, message: `서버 문구 ${code}`, requestId });
}

describe('경로 오류 → 상태 화면 (모바일)', () => {
  it('서버 403 FORBIDDEN → L-S4, 허용 역할을 모르므로 두 번째 문장만', async () => {
    renderRouteError(apiError(403, 'FORBIDDEN'));
    expect(
      await screen.findByRole('heading', { level: 1, name: '이 화면을 볼 수 있는 권한이 없어요' }),
    ).toBeInTheDocument();
    expect(screen.getByText('권한이 필요하면 원장님에게 문의해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '처음 화면으로' })).toBeInTheDocument();
  });

  it('404 → L-S3b', async () => {
    renderRouteError(apiError(404, 'NOT_FOUND'));
    expect(await screen.findByText('찾을 수 없는 화면이에요')).toBeInTheDocument();
  });

  it('시간 초과 → L-S3a, 요청 ID 없음, [다시 시도]는 Secondary (design-system 7.1)', async () => {
    renderRouteError(new TimeoutError());
    expect(await screen.findByText('일시적인 문제로 화면을 불러오지 못했어요')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '요청 ID 복사' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveAttribute(
      'data-variant',
      'secondary',
    );
  });

  it('5xx(요청 ID 있음) → L-S3a + 요청 ID 앞 8자리', async () => {
    renderRouteError(apiError(503, 'INTERNAL_ERROR', '0193a6f2-aaaa-bbbb'));
    expect(await screen.findByText('일시적인 문제로 화면을 불러오지 못했어요')).toBeInTheDocument();
    expect(screen.getByText(/0193a6f2/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '요청 ID 복사' })).toBeInTheDocument();
  });

  it('네트워크 오류 → 콘텐츠 영역 L-S7 [다시 시도]', async () => {
    renderRouteError(new NetworkError());
    expect(
      await screen.findByRole('heading', { level: 1, name: '인터넷에 연결되어 있지 않아요' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveAttribute(
      'data-variant',
      'secondary',
    );
  });

  it('사용 중 재발급 403 거부(CSRF) → L-S3a — L-S4 아님, 요청 ID 없음 (배너는 1-1 M3)', async () => {
    renderRouteError(
      new RefreshRejectedError(apiError(403, 'CSRF_REJECTED', '0193a6f2-aaaa-bbbb')),
    );
    expect(await screen.findByText('일시적인 문제로 화면을 불러오지 못했어요')).toBeInTheDocument();
    expect(screen.queryByText('이 화면을 볼 수 있는 권한이 없어요')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '요청 ID 복사' })).not.toBeInTheDocument();
  });

  it('재발급 뒤 활성 학원이 바뀌어 보내지 않은 요청 → L-S3a, 요청 ID 없음', async () => {
    renderRouteError(new ActiveAcademyChangedError(7));
    expect(await screen.findByText('일시적인 문제로 화면을 불러오지 못했어요')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '요청 ID 복사' })).not.toBeInTheDocument();
  });
});
