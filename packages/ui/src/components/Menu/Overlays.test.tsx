import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { Popover, PopoverTrigger } from '../Popover/Popover.tsx';
import { Sheet, SheetTrigger } from '../Sheet/Sheet.tsx';
import { Menu, MenuItem, MenuSeparator, MenuTrigger } from './Menu.tsx';

describe('Menu', () => {
  function renderMenu(onAction = vi.fn()) {
    render(
      <MenuTrigger>
        <Button variant="secondary">내 계정</Button>
        <Menu aria-label="내 계정 메뉴" onAction={onAction}>
          <MenuItem id="me">내 정보</MenuItem>
          <MenuItem id="password">비밀번호 변경</MenuItem>
          <MenuSeparator />
          <MenuItem id="logout" isDanger>
            로그아웃
          </MenuItem>
        </Menu>
      </MenuTrigger>,
    );
    return onAction;
  }

  it('키보드로 열고, 화살표로 이동하고, Enter로 실행한다', async () => {
    const user = userEvent.setup();
    const onAction = renderMenu();
    await user.tab();
    await user.keyboard('{Enter}');
    // RAC는 트리거 버튼을 aria-labelledby로 이어 메뉴 이름을 만든다
    const menu = await screen.findByRole('menu');
    expect(menu).toHaveAttribute('aria-label', '내 계정 메뉴');
    expect(screen.getByRole('menuitem', { name: '내 정보' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: '비밀번호 변경' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    const logout = screen.getByRole('menuitem', { name: '로그아웃' });
    expect(logout).toHaveFocus();
    expect(logout).toHaveAttribute('data-danger');
    await user.keyboard('{Enter}');
    expect(onAction.mock.calls[0]?.[0]).toBe('logout');
    await waitFor(() => expect(menu).not.toBeInTheDocument());
  });

  it('Esc로 닫히면 연 버튼으로 포커스가 돌아간다', async () => {
    const user = userEvent.setup();
    renderMenu();
    const trigger = screen.getByRole('button', { name: '내 계정' });
    await user.click(trigger);
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('Popover', () => {
  it('열면 이름 붙은 대화상자, Esc로 닫고 포커스 복귀', async () => {
    const user = userEvent.setup();
    render(
      <PopoverTrigger>
        <Button variant="tertiary">알림 열기</Button>
        <Popover aria-label="알림">
          <p>새 알림이 없어요</p>
        </Popover>
      </PopoverTrigger>,
    );
    const trigger = screen.getByRole('button', { name: '알림 열기' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: '알림' });
    expect(dialog).toHaveTextContent('새 알림이 없어요');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('Sheet (바텀시트)', () => {
  function renderSheet() {
    render(
      <SheetTrigger>
        <Button>학원 전환</Button>
        <Sheet title="학원 선택" footer={<Button fullWidth>가족 코드로 학원 추가</Button>}>
          <button type="button">해오름 수학학원</button>
        </Sheet>
      </SheetTrigger>,
    );
    return screen.getByRole('button', { name: '학원 전환' });
  }

  it('열면 제목으로 이름 붙은 모달 대화상자 + 포커스가 안으로 이동', async () => {
    const user = userEvent.setup();
    const trigger = renderSheet();
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: '학원 선택' });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    expect(screen.getByRole('button', { name: '닫기' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '가족 코드로 학원 추가' })).toBeInTheDocument();
  });

  it('포커스가 시트 안에 갇힌다 (Tab 순환)', async () => {
    const user = userEvent.setup();
    await user.click(renderSheet());
    const dialog = await screen.findByRole('dialog', { name: '학원 선택' });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it('[닫기]로 닫히면 연 버튼으로 포커스 복귀', async () => {
    const user = userEvent.setup();
    const trigger = renderSheet();
    await user.click(trigger);
    await screen.findByRole('dialog', { name: '학원 선택' });
    await user.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('Esc로 닫힌다', async () => {
    const user = userEvent.setup();
    const trigger = renderSheet();
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: '학원 선택' });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('하단 안전 영역은 한 곳에만: 하단 버튼이 있으면 표시(data-has-footer), 없으면 없음 (7.9)', async () => {
    const { rerender } = render(
      <Sheet isOpen title="학원 선택" footer={<Button fullWidth>추가</Button>}>
        내용
      </Sheet>,
    );
    expect(await screen.findByRole('dialog', { name: '학원 선택' })).toHaveAttribute(
      'data-has-footer',
    );
    rerender(
      <Sheet isOpen title="학원 선택">
        내용
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: '학원 선택' })).not.toHaveAttribute(
      'data-has-footer',
    );
  });

  it('제어 모드: isOpen·onOpenChange', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Sheet isOpen onOpenChange={onOpenChange} title="학원 선택">
        내용
      </Sheet>,
    );
    await screen.findByRole('dialog', { name: '학원 선택' });
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('Menu 머리·꼬리 줄', () => {
  it('제목 줄과 안내 줄을 메뉴 위아래에 보이고, 항목을 고른 뒤에도 메뉴를 열어 둘 수 있다', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <MenuTrigger>
        <Button variant="secondary">학원 전환</Button>
        <Menu
          aria-label="학원 선택"
          header="학원 선택"
          footer={<span role="alert">학원 전환은 준비 중이에요</span>}
          shouldCloseOnSelect={false}
          onAction={onAction}
        >
          <MenuItem id="a">별빛영어교실</MenuItem>
        </Menu>
      </MenuTrigger>,
    );
    // 키보드로 열면 첫 항목에 포커스가 간다
    await user.tab();
    await user.keyboard('{Enter}');
    await screen.findByRole('menuitem', { name: '별빛영어교실' });
    await user.keyboard('{Enter}');
    expect(onAction.mock.calls[0]?.[0]).toBe('a');
    // 선택 뒤에도 열려 있음 (메뉴 이름은 트리거 버튼이 우선 — PR A 확인)
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('학원 전환은 준비 중이에요');
  });

  it('footerLive: 안내 영역을 내용 없이도 미리 두고(role=alert) 내용만 채운다 (QA B-14)', async () => {
    function Harness({ notice }: { notice: string | null }) {
      return (
        <MenuTrigger defaultOpen>
          <Button variant="secondary">학원 전환</Button>
          <Menu aria-label="학원 선택" footer={notice ?? undefined} footerLive="alert">
            <MenuItem id="a">별빛영어교실</MenuItem>
          </Menu>
        </MenuTrigger>
      );
    }
    const { rerender } = render(<Harness notice={null} />);
    await screen.findByRole('menu');
    const region = screen.getByRole('alert');
    expect(region).toBeEmptyDOMElement();
    expect(region).toHaveAttribute('data-empty');
    rerender(<Harness notice="학원 전환은 준비 중이에요" />);
    expect(screen.getByRole('alert')).toBe(region);
    expect(region).toHaveTextContent('학원 전환은 준비 중이에요');
    expect(region).not.toHaveAttribute('data-empty');
  });
});
