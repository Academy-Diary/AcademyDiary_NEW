// 확인 대화상자 (design-system 7.9 접근성·7.10, 01-auth 5.5 AU-M5)
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { Dialog } from './Dialog.tsx';

const BODY =
  '로그아웃하면 이 기기로 알림이 오지 않아요. 다시 이용하려면 아이디와 비밀번호를 입력해야 해요.';

function Harness({ onConfirm = vi.fn() }: { onConfirm?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onPress={() => setOpen(true)}>
        내 정보 로그아웃
      </Button>
      <Dialog
        isOpen={open}
        onOpenChange={setOpen}
        title="로그아웃할까요?"
        actions={
          <>
            <Button variant="secondary" slot="close">
              취소
            </Button>
            <Button onPress={onConfirm}>로그아웃</Button>
          </>
        }
      >
        {BODY}
      </Dialog>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

/** 대화상자 본문(설명) 요소 */
const bodyOf = (dialog: HTMLElement) =>
  document.getElementById(dialog.getAttribute('aria-describedby') ?? '');

async function open() {
  const user = userEvent.setup();
  const opener = screen.getByRole('button', { name: '내 정보 로그아웃' });
  await user.click(opener);
  const dialog = await screen.findByRole('alertdialog');
  return { user, opener, dialog };
}

describe('Dialog (확인 대화상자)', () => {
  it('제목이 이름(h2), 본문이 설명으로 읽히고, 열리면 대화상자에 포커스 — 바깥은 가려진다', async () => {
    render(<Harness />);
    const { dialog } = await open();
    expect(dialog).toHaveAccessibleName('로그아웃할까요?');
    expect(dialog).toHaveAccessibleDescription(BODY);
    expect(
      within(dialog).getByRole('heading', { level: 2, name: '로그아웃할까요?' }),
    ).toBeVisible();
    expect(dialog).toHaveFocus();
    // 바깥 요소는 스크린리더에서 숨김 — 브라우저는 inert, jsdom은 대체 경로 aria-hidden.
    // 읽히는 버튼은 [취소]·[로그아웃]뿐 — 숨은 닫기 버튼("무시")이 없다 (QA 설계 이슈 결정안 1.2)
    const buttons = screen.getAllByRole('button').map((button) => button.textContent);
    expect(buttons).toEqual(['취소', '로그아웃']);
    expect(document.querySelector('[data-slot="dialog"] button[tabindex="-1"]')).toBeNull();
  });

  it('Esc로 닫히고 연 버튼으로 포커스가 돌아간다', async () => {
    render(<Harness />);
    const { user, opener } = await open();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('포커스를 대화상자 안에 가둔다 (Tab·Shift+Tab 순환) — 본문이 넘치지 않으면 Tab 첫 순서는 [취소]', async () => {
    render(<Harness />);
    const { user, dialog } = await open();
    expect(bodyOf(dialog)).not.toHaveAttribute('tabindex');
    const cancel = within(dialog).getByRole('button', { name: '취소' });
    const confirm = within(dialog).getByRole('button', { name: '로그아웃' });
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.tab();
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
  });

  it('[취소](slot="close")로 닫히고 포커스 복귀, 주 버튼은 동작만 하고 닫기는 화면이 정한다', async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    const first = await open();
    await first.user.click(within(first.dialog).getByRole('button', { name: '로그아웃' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    await first.user.click(within(first.dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(first.opener).toHaveFocus());
  });

  it('딤은 누른 곳·뗀 곳이 모두 딤일 때만 닫는다 (7.9, 결정안 1.2)', async () => {
    render(<Harness />);
    const { user, dialog } = await open();
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as Element;
    const body = bodyOf(dialog) as Element;
    // 본문에서 글자를 끌어 선택하다 딤에서 뗌 / 딤에서 눌러 본문에서 뗌 → 닫히지 않음
    for (const [from, to] of [
      [body, overlay],
      [overlay, body],
    ]) {
      await user.pointer([
        { keys: '[MouseLeft>]', target: from },
        { target: to },
        { keys: '[/MouseLeft]' },
      ]);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    }
    // 손을 떼는 순간(pointerup)이 아니라 click에서 닫는다 — 뒤이은 click이 아래 화면에 떨어지지 않게
    fireEvent.pointerDown(overlay);
    fireEvent.pointerUp(overlay);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(overlay);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('딤 클릭 한 번으로 닫힌다', async () => {
    render(<Harness />);
    const { user } = await open();
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as Element;
    await user.click(overlay);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('본문이 넘치면 본문이 Tab 포커스를 받아 키보드로 스크롤할 수 있다 (결정안 2.5)', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100);
    render(<Harness />);
    const { user, dialog } = await open();
    const body = bodyOf(dialog);
    expect(body).toHaveAttribute('tabindex', '0');
    expect(body).toHaveTextContent(BODY);
    await user.tab();
    expect(body).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole('button', { name: '취소' })).toHaveFocus();
  });
});
