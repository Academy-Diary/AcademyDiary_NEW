import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Bell } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { UiProvider } from '../../provider/UiProvider.tsx';
import { CountBadge } from '../Badge/Badge.tsx';
import { IconButton } from './IconButton.tsx';

describe('IconButton', () => {
  it('label이 접근성 이름이 되고 아이콘은 숨긴다', () => {
    render(<IconButton label="알림" icon={<Bell data-testid="icon" />} />);
    const button = screen.getByRole('button', { name: '알림' });
    expect(button).toHaveAttribute('data-slot', 'icon-button');
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
  });

  it('키보드 포커스에 툴팁으로 이름을 보여준다', async () => {
    const user = userEvent.setup();
    render(<IconButton label="알림" icon={<Bell />} />);
    await user.tab();
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip).toHaveTextContent('알림');
    expect(screen.getByRole('button', { name: '알림' })).toHaveAttribute(
      'aria-describedby',
      tooltip.id,
    );
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('UiProvider product="mobile"이면 기본으로 툴팁이 없다 (툴팁은 웹 전용)', async () => {
    const user = userEvent.setup();
    render(
      <UiProvider product="mobile">
        <IconButton label="내 정보" icon={<Bell />} />
      </UiProvider>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: '내 정보' })).toHaveFocus();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('UiProvider product="web"이면 기본으로 툴팁이 있다', async () => {
    const user = userEvent.setup();
    render(
      <UiProvider product="web">
        <IconButton label="알림" icon={<Bell />} />
      </UiProvider>,
    );
    await user.tab();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('알림');
  });

  it('비활성 버튼은 마우스를 올려도 툴팁이 열리지 않는다', async () => {
    const user = userEvent.setup();
    render(<IconButton label="알림" icon={<Bell />} isDisabled />);
    await user.hover(screen.getByRole('button', { name: '알림' }));
    await new Promise((r) => setTimeout(r, 600));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('showTooltip=false면 툴팁이 없다 (모바일)', async () => {
    const user = userEvent.setup();
    render(<IconButton label="내 정보" icon={<Bell />} showTooltip={false} />);
    await user.tab();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('누르면 onPress, 비활성이면 호출 안 됨', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    const { rerender } = render(<IconButton label="닫기" icon={<Bell />} onPress={onPress} />);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onPress).toHaveBeenCalledTimes(1);

    rerender(<IconButton label="닫기" icon={<Bell />} onPress={onPress} isDisabled />);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('배지(알림 수)는 이름에 섞이지 않는다 — 개수는 label에 넣는다', () => {
    render(<IconButton label="알림 3개" icon={<Bell />} badge={<CountBadge count={3} />} />);
    expect(screen.getByRole('button', { name: '알림 3개' })).toHaveTextContent('3');
  });
});
