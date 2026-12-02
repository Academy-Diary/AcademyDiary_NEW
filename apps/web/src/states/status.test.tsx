/** 학원 단위 전체 화면 상태 (00-layout 4장 L-S5·L-S6·L-S9) */
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';
import { createUser } from '../test/user.ts';

describe('/status 전체 화면 상태', () => {
  it('L-S5a 원장 승인 대기: 학원명·신청일·진행 단계', async () => {
    setMockScenario('chief-pending');
    const { history } = renderApp('/members');
    expect(
      await screen.findByRole('heading', { level: 1, name: '학원 등록을 검토하고 있어요' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
    expect(screen.getByText(/학원명 다온수학학원 · 신청일 /)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: '진행 단계' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '새로고침' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
  });

  it('L-S5a 재신청이면 재신청일', async () => {
    setMockScenario('chief-reapplied');
    renderApp('/');
    expect(await screen.findByText(/재신청일 2026\. 12\. 2\./)).toBeInTheDocument();
  });

  it('L-S5b 강사 승인 대기: 다른 소속이 없으면 [다른 학원 선택] 없음', async () => {
    setMockScenario('teacher-pending');
    renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: /원장님의 승인을 기다리고 있어요/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다른 학원 선택' })).not.toBeInTheDocument();
  });

  it('L-S5b 다른 소속이 있으면 [다른 학원 선택]', async () => {
    setMockScenario('teacher-pending-multi');
    renderApp('/');
    expect(await screen.findByRole('button', { name: '다른 학원 선택' })).toBeInTheDocument();
  });

  it('L-S6a 원장 반려: 사유 / 사유 없음 문구', async () => {
    setMockScenario('chief-rejected');
    renderApp('/');
    expect(
      await screen.findByText('사업자 정보와 학원 이름이 일치하지 않아요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '정보 수정해 재신청' })).toBeInTheDocument();
  });

  it('L-S6a 사유 없음', async () => {
    setMockScenario('chief-rejected-no-reason');
    renderApp('/');
    expect(await screen.findByText('운영자가 사유를 남기지 않았어요.')).toBeInTheDocument();
  });

  it('L-S6b 강사 반려', async () => {
    setMockScenario('teacher-rejected');
    renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: '가입 신청이 반려됐어요' }),
    ).toBeInTheDocument();
  });

  it('L-S6c 이용 정지: 원장은 운영자에게, 강사는 원장님에게', async () => {
    setMockScenario('chief-suspended');
    const first = renderApp('/');
    expect(await screen.findByText(/운영자에게 문의해 주세요/)).toBeInTheDocument();
    first.unmount();
    setMockScenario('teacher-suspended');
    renderApp('/');
    expect(await screen.findByText(/원장님에게 문의해 주세요/)).toBeInTheDocument();
  });

  it('L-S5d 승인됨(1회): 받침에 맞는 조사 + [시작하기]', async () => {
    setMockScenario('chief-approved');
    renderApp('/');
    expect(await screen.findByText(/이제 다온수학학원을 이용할 수 있어요/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '시작하기' })).toBeInTheDocument();
  });

  it('L-S9 웹에서 쓸 학원 없음', async () => {
    setMockScenario('no-academy');
    renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: '웹에서 이용할 수 있는 학원이 없어요' }),
    ).toBeInTheDocument();
  });

  it('아직 없는 기능 버튼 → 전체 화면 L-D1, [뒤로]로 돌아온다', async () => {
    setMockScenario('chief-rejected');
    const user = createUser();
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: '정보 수정해 재신청' }));
    expect(
      await screen.findByText('정보 수정해 재신청 화면은 Phase 1-3에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '뒤로' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: '학원 등록이 반려됐어요' }),
    ).toBeInTheDocument();
  });

  it('[새로고침] → 승인됐으면 첫 화면으로', async () => {
    setMockScenario('teacher-pending');
    const user = createUser();
    const { history } = renderApp('/');
    const refresh = await screen.findByRole('button', { name: '새로고침' });
    setMockScenario('teacher-ready');
    await user.click(refresh);
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
  });

  it('들어갈 수 있는 사람이 /status로 오면 첫 화면으로', async () => {
    const { history } = renderApp('/status');
    await waitFor(() => expect(history.location.pathname).toBe('/members'));
  });
});
