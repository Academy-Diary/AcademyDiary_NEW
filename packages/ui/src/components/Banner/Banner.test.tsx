import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Banner } from './Banner.tsx';

describe('Banner', () => {
  it('danger 배너는 role="alert"', () => {
    render(
      <Banner tone="danger" details="요청 ID 0193a6f2">
        저장하지 못했어요. 입력한 내용은 그대로 있어요. 다시 시도해 주세요.
      </Banner>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('저장하지 못했어요');
    expect(alert).toHaveTextContent('요청 ID 0193a6f2');
  });

  it('그 외 기본은 라이브 영역 아님, live로 지정 가능', () => {
    const { rerender } = render(
      <Banner tone="warning">보강 일정이 정해지지 않은 휴강이 2건 있어요</Banner>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    rerender(
      <Banner tone="warning" live="status">
        인터넷 연결이 끊겼어요. 연결되면 자동으로 다시 불러올게요.
      </Banner>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('인터넷 연결이 끊겼어요');
  });

  it('info 배너만 닫기 버튼을 가진다', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <Banner tone="info" onDismiss={onDismiss}>
        안내
      </Banner>,
    );
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('동작 링크를 오른쪽에 둔다', () => {
    render(
      <Banner tone="danger" action={<a href="/bills">납부하기</a>}>
        미납된 학원비가 있어요
      </Banner>,
    );
    expect(screen.getByRole('link', { name: '납부하기' })).toBeInTheDocument();
  });
});
