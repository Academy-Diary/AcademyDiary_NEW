// 비밀번호 칸 (design-system 7.2, 01-auth 4.1 비밀번호 칸·Caps Lock 안내, 11장 보기/숨기기)
import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PasswordField } from './PasswordField.tsx';

const getInput = () => screen.getByLabelText('비밀번호') as HTMLInputElement;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PasswordField', () => {
  it('처음에는 가려진 칸이고, 모바일 키보드가 값을 바꾸지 않게 대문자·자동 고침을 끈다', () => {
    render(<PasswordField label="비밀번호" autoComplete="current-password" enterKeyHint="go" />);
    const input = getInput();
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    expect(input).toHaveAttribute('enterkeyhint', 'go');
    expect(input).toHaveAttribute('autocapitalize', 'none');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
  });

  it('보기 버튼: 이름이 보이는 글자와 함께 바뀌고 aria-pressed는 없다, 포커스는 버튼에 남는다', async () => {
    const user = userEvent.setup();
    render(<PasswordField label="비밀번호" />);
    const input = getInput();
    const toggle = screen.getByRole('button', { name: '비밀번호 보기' });
    expect(toggle).not.toHaveAttribute('aria-pressed');
    expect(toggle).toHaveAttribute('aria-controls', input.id);
    expect(toggle).toHaveAttribute('type', 'button');
    // 누른 결과 알림 영역: 칸 바로 뒤(칸 → 알림 → 버튼), 늘 있고 처음에는 비어 있음(읽지 않음)
    const notice = input.nextElementSibling;
    expect(notice).toHaveAttribute('aria-live', 'polite');
    expect(notice?.nextElementSibling).toBe(toggle);
    expect(notice).toBeEmptyDOMElement();

    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAccessibleName('비밀번호 숨기기');
    expect(toggle).toHaveTextContent('숨기기');
    expect(notice).toHaveTextContent('비밀번호가 보여요');
    expect(toggle).toHaveFocus();

    // 키보드: 칸 → Tab → 버튼, Space로 다시 숨기기 (포커스 유지)
    await user.click(input);
    await user.tab();
    expect(toggle).toHaveFocus();
    await user.keyboard(' ');
    expect(input).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAccessibleName('비밀번호 보기');
    expect(notice).toHaveTextContent('비밀번호가 숨겨졌어요');
    expect(toggle).toHaveFocus();
    expect(toggle).not.toHaveAttribute('aria-pressed');
  });

  it('제출할 때(요청 전·검증 실패 포함)와 뒤로가기 복원 때 숨김으로 되돌리고 알리지 않는다 (결정안 S-2)', async () => {
    const user = userEvent.setup();
    const typeAtSubmit: string[] = [];
    const ref = createRef<HTMLInputElement>();
    render(
      <>
        <form
          onSubmit={(event) => {
            event.preventDefault(); // 화면 검증 실패처럼 요청 없이 끝나도 같다
            typeAtSubmit.push(getInput().type);
          }}
        >
          <PasswordField label="비밀번호" ref={ref} />
          <button type="submit">로그인</button>
        </form>
        <form onSubmit={(event) => event.preventDefault()}>
          <button type="submit">검색</button>
        </form>
      </>,
    );
    const input = getInput();
    expect(ref.current).toBe(input); // 화면이 준 ref도 그대로 칸을 가리킨다
    const notice = input.nextElementSibling;
    const show = () => user.click(screen.getByRole('button', { name: '비밀번호 보기' }));

    await show();
    await user.click(screen.getByRole('button', { name: '검색' })); // 다른 폼 제출은 상관없음
    expect(input).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: '로그인' }));
    expect(typeAtSubmit).toEqual(['password']); // 화면의 onSubmit이 돌 때 이미 숨김
    expect(screen.getByRole('button', { name: '비밀번호 보기' })).toBeInTheDocument();
    expect(notice).toBeEmptyDOMElement();

    await show();
    await user.type(input, '{Enter}');
    expect(typeAtSubmit).toEqual(['password', 'password']);

    await show();
    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: false }));
    expect(input).toHaveAttribute('type', 'text');
    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
    expect(input).toHaveAttribute('type', 'password');
    expect(notice).toBeEmptyDOMElement();
  });

  it('언마운트하면 submit·pageshow 리스너를 지운다', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const addWindow = vi.spyOn(window, 'addEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<PasswordField label="비밀번호" />);
    const submit = add.mock.calls.filter(([type]) => type === 'submit');
    const pageshow = addWindow.mock.calls.filter(([type]) => type === 'pageshow');
    expect(submit).toHaveLength(1);
    expect(pageshow).toHaveLength(1);
    unmount();
    expect(remove).toHaveBeenCalledWith(...submit[0]);
    expect(removeWindow).toHaveBeenCalledWith(...pageshow[0]);
  });

  it('버튼 이름은 칸 라벨로 만든다 — 비밀번호 칸이 여러 개여도 구분된다', async () => {
    const user = userEvent.setup();
    render(
      <>
        <PasswordField label="현재 비밀번호" />
        <PasswordField label="새 비밀번호" />
      </>,
    );
    expect(screen.getByRole('button', { name: '현재 비밀번호 보기' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '새 비밀번호 보기' }));
    expect(screen.getByRole('button', { name: '새 비밀번호 숨기기' })).toBeInTheDocument();
    expect(screen.getByLabelText('현재 비밀번호')).toHaveAttribute('type', 'password');
  });

  it('보이게 바꿔도 입력한 값과 에러 연결은 그대로다', async () => {
    const user = userEvent.setup();
    render(<PasswordField label="비밀번호" errorMessage="비밀번호를 입력해 주세요" />);
    const input = getInput();
    await user.type(input, 'abcd1234');
    await user.click(screen.getByRole('button', { name: '비밀번호 보기' }));
    expect(input).toHaveValue('abcd1234');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('비밀번호를 입력해 주세요');
  });

  it('id를 주면 그 id로 칸과 버튼을 잇고, 칸이 비활성이면 보기 버튼도 비활성', () => {
    render(<PasswordField label="비밀번호" id="login-password" isDisabled />);
    const toggle = screen.getByRole('button', { name: '비밀번호 보기' });
    expect(getInput()).toHaveAttribute('id', 'login-password');
    expect(toggle).toHaveAttribute('aria-controls', 'login-password');
    expect(getInput()).toBeDisabled();
    expect(toggle).toBeDisabled();
  });

  describe('Caps Lock 안내 (capsLockHint — 웹 로그인)', () => {
    it('칸에 포커스가 있고 Caps Lock이 켜지면 polite 라이브 영역에 안내, 칸을 벗어나면 사라진다', async () => {
      const user = userEvent.setup();
      render(<PasswordField label="비밀번호" capsLockHint />);
      const input = getInput();
      // 라이브 영역은 처음부터 있고 비어 있다
      const live = input
        .closest('[data-slot="password-field"]')
        ?.querySelector('[data-slot="caps-lock-hint"]');
      expect(live).toHaveAttribute('aria-live', 'polite');
      expect(live).toBeEmptyDOMElement();

      await user.click(input);
      await user.keyboard('{CapsLock}');
      expect(live).toHaveTextContent('Caps Lock이 켜져 있어요');
      // 에러가 아니다 — aria-invalid 없음
      expect(input).not.toHaveAttribute('aria-invalid');

      await user.tab(); // 보기 버튼으로
      expect(live).toBeEmptyDOMElement();

      // 다시 들어와 아무 키나 누르면 켜진 상태를 다시 읽는다
      await user.click(input);
      await user.keyboard('A');
      expect(live).toHaveTextContent('Caps Lock이 켜져 있어요');
      // 끄면 사라진다 (user-event는 끈 상태를 다음 키부터 알려 주므로 한 글자 더 입력)
      await user.keyboard('{CapsLock}a');
      expect(live).toBeEmptyDOMElement();
    });

    it('Caps Lock 키를 누를 때 keydown만 오는 브라우저도 바로 안내한다 (macOS 등)', () => {
      render(<PasswordField label="비밀번호" capsLockHint />);
      fireEvent.keyDown(getInput(), { key: 'CapsLock', modifierCapsLock: true });
      expect(screen.getByText('Caps Lock이 켜져 있어요')).toBeInTheDocument();
    });

    it('capsLockHint가 없으면 안내·라이브 영역을 만들지 않는다 (모바일)', async () => {
      const user = userEvent.setup();
      render(<PasswordField label="비밀번호" />);
      await user.click(getInput());
      await user.keyboard('{CapsLock}');
      expect(screen.queryByText('Caps Lock이 켜져 있어요')).toBeNull();
      expect(document.querySelector('[data-slot="caps-lock-hint"]')).toBeNull();
    });
  });
});
