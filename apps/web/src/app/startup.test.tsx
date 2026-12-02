/** 시작 흐름 (00-common 17.1-3): 재발급 → 세션 → 분기 */
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';
import { createUser } from '../test/user.ts';

describe('시작 흐름', () => {
  it('원장은 첫 화면 "구성원"으로 간다', async () => {
    const { history } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: '구성원' })).toBeInTheDocument();
    expect(history.location.pathname).toBe('/members');
    expect(screen.getByText('구성원 화면은 Phase 1-4에서 만들 예정이에요.')).toBeInTheDocument();
    expect(screen.getByText('개발용')).toBeInTheDocument();
  });

  it('강사는 첫 화면 "출석"으로 간다', async () => {
    setMockScenario('teacher-ready');
    const { history } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: '출석' })).toBeInTheDocument();
    expect(history.location.pathname).toBe('/attendance');
  });

  it('로그인 안 됨(시작 재발급 401) → 로그인 자리, 만료 배너 없음', async () => {
    setMockScenario('signed-out');
    const { history } = renderApp('/members');
    expect(
      await screen.findByText('로그인 화면은 Phase 1-1에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(
      screen.queryByText('로그인이 만료됐어요. 다시 로그인해 주세요.'),
    ).not.toBeInTheDocument();
  });

  it('로그인 화면 ?reason=expired → L-S8 배너', async () => {
    setMockScenario('signed-out');
    renderApp('/login?reason=expired');
    expect(
      await screen.findByText('로그인이 만료됐어요. 다시 로그인해 주세요.'),
    ).toBeInTheDocument();
  });

  it('재발급 5xx → 전체 화면 L-S3a + 요청 ID', async () => {
    setMockScenario('refresh-error');
    renderApp('/');
    expect(await screen.findByText('일시적인 문제로 화면을 불러오지 못했어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '요청 ID 복사' })).toBeInTheDocument();
  });

  it('재발급 네트워크 오류 → 전체 화면 L-S7', async () => {
    setMockScenario('offline');
    renderApp('/');
    expect(await screen.findByText('인터넷에 연결되어 있지 않아요')).toBeInTheDocument();
  });

  it.each(['session-invalid', 'session-html'] as const)(
    '세션 응답 형식 오류(%s) → L-S3a, 요청 ID 없음',
    async (name) => {
      setMockScenario(name);
      renderApp('/');
      expect(
        await screen.findByText('일시적인 문제로 화면을 불러오지 못했어요'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '요청 ID 복사' })).not.toBeInTheDocument();
    },
  );

  it('L-S3a [다시 시도] → 성공하면 첫 화면', async () => {
    setMockScenario('session-error');
    const user = createUser();
    renderApp('/');
    // 5xx는 쿼리가 1번 자동 재시도(약 1초) 한 뒤 화면에 보인다
    const retry = await screen.findByRole('button', { name: '다시 시도' }, { timeout: 4000 });
    setMockScenario('chief-ready');
    await user.click(retry);
    expect(await screen.findByRole('heading', { level: 1, name: '구성원' })).toBeInTheDocument();
  });

  it('없는 주소 → L-S3b', async () => {
    renderApp('/no-such-page');
    expect(await screen.findByText('찾을 수 없는 화면이에요')).toBeInTheDocument();
  });

  it('운영자(소속 없음) → 운영자 영역 학원 승인', async () => {
    setMockScenario('admin');
    const { history } = renderApp('/');
    await waitFor(() => expect(history.location.pathname).toBe('/admin/academies'));
    expect(await screen.findByRole('heading', { level: 1, name: '학원 승인' })).toBeInTheDocument();
    expect(screen.getByText('운영자 모드')).toBeInTheDocument();
  });
});
