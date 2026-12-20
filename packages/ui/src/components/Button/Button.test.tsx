import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, type ButtonVariant } from './Button.tsx';

describe('Button', () => {
  it.each<ButtonVariant>(['primary', 'secondary', 'tertiary', 'danger', 'danger-outline'])(
    '%s 변형·크기를 data 속성으로 노출한다',
    (variant) => {
      render(
        <Button variant={variant} size="lg">
          저장
        </Button>,
      );
      const button = screen.getByRole('button', { name: '저장' });
      expect(button).toHaveAttribute('data-variant', variant);
      expect(button).toHaveAttribute('data-size', 'lg');
      expect(button).toHaveAttribute('data-slot', 'button');
    },
  );

  it('기본값은 primary·md', () => {
    render(<Button>저장</Button>);
    const button = screen.getByRole('button', { name: '저장' });
    expect(button).toHaveAttribute('data-variant', 'primary');
    expect(button).toHaveAttribute('data-size', 'md');
  });

  it('클릭·Enter·Space로 onPress가 호출된다', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(<Button onPress={onPress}>저장</Button>);
    const button = screen.getByRole('button', { name: '저장' });

    await user.click(button);
    await user.tab();
    await user.tab({ shift: true });
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onPress).toHaveBeenCalledTimes(3);
  });

  it('키보드 포커스일 때만 data-focus-visible이 붙는다', async () => {
    const user = userEvent.setup();
    render(<Button>저장</Button>);
    const button = screen.getByRole('button', { name: '저장' });

    await user.click(button);
    expect(button).not.toHaveAttribute('data-focus-visible');
    await user.tab();
    await user.tab({ shift: true });
    expect(button).toHaveAttribute('data-focus-visible');
  });

  it('비활성이면 눌러도 동작하지 않고 Tab 순서에서 빠진다', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(
      <Button isDisabled onPress={onPress}>
        저장
      </Button>,
    );
    const button = screen.getByRole('button', { name: '저장' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('data-disabled');

    await user.click(button);
    await user.tab();
    expect(button).not.toHaveFocus();
    expect(onPress).not.toHaveBeenCalled();
  });

  it('loading이면 스피너 + 진행 문구로 바뀌고, aria-busy·aria-disabled로 알리고, 누름을 막는다', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    const { rerender } = render(
      <Button onPress={onPress} loadingText="저장 중">
        저장
      </Button>,
    );
    const button = screen.getByRole('button', { name: '저장' });
    rerender(
      <Button onPress={onPress} isLoading loadingText="저장 중">
        저장
      </Button>,
    );

    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('data-pending');
    expect(button).toHaveTextContent('저장 중');
    expect(button.querySelector('[data-slot="spinner"]')).not.toBeNull();
    // 스피너는 장식 — 버튼 안에 별도 status를 만들지 않는다
    expect(button.querySelector('[role="status"]')).toBeNull();

    await user.click(button);
    button.focus();
    await user.keyboard('{Enter}');
    expect(onPress).not.toHaveBeenCalled();
    // 진행 중에도 포커스는 유지 (버튼이 사라지거나 disabled 되지 않음)
    expect(button).toHaveFocus();
    expect(button).not.toBeDisabled();
  });

  it('loadingText가 있으면 처음부터 두 내용을 겹쳐 그리고, 쓰지 않는 쪽은 숨긴다 (폭 고정 — 7.1)', () => {
    const { rerender, container } = render(<Button loadingText="저장 중">저장</Button>);
    const layers = container.querySelectorAll('[data-slot="button-layer"]');
    expect(layers).toHaveLength(2);
    const [idle, loading] = Array.from(layers);
    expect(idle).not.toHaveAttribute('aria-hidden');
    expect(idle).toHaveAttribute('data-active');
    expect(loading).toHaveAttribute('aria-hidden', 'true');
    expect(loading).not.toHaveAttribute('data-active');
    expect(screen.getByRole('button', { name: '저장' })).toBeInTheDocument();

    rerender(
      <Button loadingText="저장 중" isLoading>
        저장
      </Button>,
    );
    // 같은 두 칸이 그대로 있고 보이는 쪽만 바뀐다
    const after = container.querySelectorAll('[data-slot="button-layer"]');
    expect(after[0]).toBe(idle);
    expect(after[1]).toBe(loading);
    expect(idle).toHaveAttribute('aria-hidden', 'true');
    expect(loading).toHaveAttribute('data-active');
    expect(screen.getByRole('button', { name: '저장 중' })).toBeInTheDocument();
  });

  it('loading을 쓰지 않는 버튼은 겹친 칸이 없다', () => {
    const { container } = render(<Button>취소</Button>);
    expect(container.querySelectorAll('[data-slot="button-layer"]')).toHaveLength(0);
  });

  it('글자는 줄어들 수 있는 칸(span)에 담는다 — 버튼보다 길면 그 안에서 어절 단위로 줄을 바꾼다 (7.1, B-1)', () => {
    const { container } = render(
      <>
        <Button icon={<svg />}>가족 코드 입력</Button>
        <Button loadingText="확인 중">새로고침</Button>
      </>,
    );
    const [plain, loadable] = Array.from(container.querySelectorAll('[data-slot="button"]'));
    // 버튼 바로 아래(또는 겹친 칸 바로 아래)에 맨 글자가 없다 — 맨 글자는 flex 안에서 최소 폭 아래로 줄지 않아 넘친다
    const bareText = (el: Element) =>
      Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
    expect(bareText(plain!)).toBe(false);
    expect(plain!.lastElementChild).toHaveTextContent('가족 코드 입력');
    const layers = Array.from(loadable!.querySelectorAll('[data-slot="button-layer"]'));
    expect(layers.map((layer) => bareText(layer))).toEqual([false, false]);
    expect(layers.map((layer) => layer.lastElementChild?.textContent)).toEqual([
      '새로고침',
      '확인 중',
    ]);
  });

  it('loadingText가 없으면 원래 글자를 유지한다', () => {
    render(<Button isLoading>저장</Button>);
    expect(screen.getByRole('button')).toHaveTextContent('저장');
  });

  it('아이콘은 장식으로 숨기고 이름은 글자에서 얻는다', () => {
    render(<Button icon={<svg data-testid="icon" />}>청구서 발송</Button>);
    const button = screen.getByRole('button', { name: '청구서 발송' });
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(button).toContainElement(screen.getByTestId('icon'));
  });

  it('submit 버튼은 loading 중 폼을 다시 제출하지 않는다', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" isLoading loadingText="저장 중">
          저장
        </Button>
      </form>,
    );
    await user.click(screen.getByRole('button'));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
