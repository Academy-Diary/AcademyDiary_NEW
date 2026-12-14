// 입력 칸 (design-system 7.2, 01-auth 11장 폼 접근성)
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TextField } from './TextField.tsx';

describe('TextField', () => {
  it('보이는 라벨이 칸 이름이 되고 도움말이 설명으로 읽힌다', () => {
    render(<TextField label="아이디" description="영문으로 시작해 영문·숫자·밑줄(_)로 4~20자" />);
    const input = screen.getByRole('textbox', { name: '아이디' });
    expect(screen.getByText('아이디').tagName).toBe('LABEL');
    expect(screen.getByLabelText('아이디')).toBe(input);
    expect(input).toHaveAccessibleDescription('영문으로 시작해 영문·숫자·밑줄(_)로 4~20자');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('에러 문구는 도움말 자리를 대신하고 aria-invalid·aria-describedby로 읽힌다', () => {
    const { rerender } = render(
      <TextField label="아이디" description="도움말" errorMessage="아이디를 입력해 주세요" />,
    );
    const input = screen.getByRole('textbox', { name: '아이디' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('아이디를 입력해 주세요');
    expect(screen.queryByText('도움말')).toBeNull();
    expect(input.closest('[data-slot="text-field"]')).toHaveAttribute('data-invalid');

    // 고치면 에러가 사라지고 도움말이 돌아온다 (7.2 검증 시점 4)
    rerender(<TextField label="아이디" description="도움말" errorMessage={undefined} />);
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('도움말');
    expect(screen.queryByText('아이디를 입력해 주세요')).toBeNull();
  });

  it('빈 에러 문구는 에러로 보지 않는다', () => {
    render(<TextField label="아이디" errorMessage="" />);
    expect(screen.getByRole('textbox', { name: '아이디' })).not.toHaveAttribute('aria-invalid');
  });

  it('필수여도 브라우저 검증(required·말풍선)은 쓰지 않는다 — 검증은 폼이 한다', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
    render(
      <form onSubmit={(e) => onSubmit(e.nativeEvent as SubmitEvent)}>
        <TextField label="아이디" isRequired />
        <button type="submit">로그인</button>
      </form>,
    );
    const input = screen.getByRole('textbox', { name: '아이디' });
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).not.toHaveAttribute('required');
    await user.click(screen.getByRole('button', { name: '로그인' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('입력 속성을 칸에 그대로 넘긴다 (자동 완성·키보드)', () => {
    render(
      <TextField
        label="아이디"
        name="loginId"
        placeholder="예: haneul_mom"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck="false"
        enterKeyHint="next"
        maxLength={30}
      />,
    );
    const input = screen.getByRole('textbox', { name: '아이디' });
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('name', 'loginId');
    expect(input).toHaveAttribute('placeholder', '예: haneul_mom');
    expect(input).toHaveAttribute('autocomplete', 'username');
    expect(input).toHaveAttribute('autocapitalize', 'none');
    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(input).toHaveAttribute('enterkeyhint', 'next');
    expect(input).toHaveAttribute('maxlength', '30');
  });

  it('제어 값·변경을 다루고, read-only면 값을 바꿀 수 없다 (로그인 중)', async () => {
    const user = userEvent.setup();
    function Harness({ readOnly }: { readOnly: boolean }) {
      const [value, setValue] = useState('daon');
      return <TextField label="아이디" value={value} onChange={setValue} isReadOnly={readOnly} />;
    }
    const { rerender } = render(<Harness readOnly={false} />);
    const input = screen.getByRole('textbox', { name: '아이디' });
    await user.type(input, '_chief');
    expect(input).toHaveValue('daon_chief');

    rerender(<Harness readOnly />);
    expect(input).toHaveAttribute('readonly');
    await user.type(input, 'x');
    expect(input).toHaveValue('daon_chief');
  });

  it('ref로 입력 칸에 포커스를 옮길 수 있다 (첫 에러 칸으로 이동)', () => {
    const ref = createRef<HTMLInputElement>();
    render(<TextField label="아이디" ref={ref} errorMessage="아이디를 입력해 주세요" />);
    act(() => ref.current?.focus());
    expect(screen.getByRole('textbox', { name: '아이디' })).toHaveFocus();
  });
});
