// 왼쪽 오버레이 서랍 (00-layout 2.4)
import { render, screen, waitFor } from '@testing-library/react';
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
});
