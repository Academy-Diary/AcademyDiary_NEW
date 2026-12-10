// 왼쪽 오버레이 서랍 (00-layout 2.4)
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { Drawer } from './Drawer.tsx';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onPress={() => setOpen(true)}>메뉴 열기</Button>
      <Drawer isOpen={open} onOpenChange={setOpen} aria-label="메뉴">
        <a href="#members">구성원</a>
      </Drawer>
    </>
  );
}

describe('Drawer', () => {
  it('열면 이름 있는 대화상자, Esc로 닫히고 연 버튼으로 포커스가 돌아간다', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: '메뉴 열기' });
    await user.click(opener);
    expect(await screen.findByRole('dialog', { name: '메뉴' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('숨은 닫기 버튼 "메뉴 닫기"(Tab 순서 밖)로 닫히고 "무시"는 없다, 딤 클릭으로도 닫힌다', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: '메뉴 열기' }));
    const drawer = await screen.findByRole('dialog', { name: '메뉴' });
    // 서랍 맨 앞, 읽히는 버튼은 이것 하나 (React Aria 기본 "무시"/"Dismiss" 없음)
    const close = within(drawer).getByRole('button', { name: '메뉴 닫기' });
    expect(screen.getAllByRole('button')).toEqual([close]);
    expect(drawer.firstElementChild).toBe(close);
    expect(close).toHaveAttribute('tabindex', '-1');
    expect(close).toHaveClass('u-visually-hidden'); // 화면에는 보이지 않는다
    await user.tab();
    expect(within(drawer).getByRole('link', { name: '구성원' })).toHaveFocus();
    await user.click(close);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: '메뉴 열기' }));
    await screen.findByRole('dialog', { name: '메뉴' });
    await user.click(document.querySelector('[data-slot="drawer-overlay"]') as Element);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
