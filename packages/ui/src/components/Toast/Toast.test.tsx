import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast, type ToastOptions } from './Toast.tsx';

const holder: { api?: ReturnType<typeof useToast> } = {};
function Capture() {
  const toast = useToast();
  useEffect(() => {
    holder.api = toast;
  }, [toast]);
  return null;
}

function setup() {
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>,
  );
  return (options: ToastOptions) => act(() => holder.api?.show(options));
}

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('표시 영역은 처음부터 있는 role="status" 라이브 영역이다', () => {
    setup();
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();
  });

  it('4초 뒤 사라진다', () => {
    const show = setup();
    show({ message: '저장했어요' });
    expect(screen.getByRole('status')).toHaveTextContent('저장했어요');
    act(() => vi.advanceTimersByTime(3999));
    expect(screen.getByRole('status')).toHaveTextContent('저장했어요');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('동작 버튼이 있으면 6초', () => {
    const show = setup();
    show({ message: '삭제했어요', action: { label: '되돌리기', onAction: () => {} } });
    act(() => vi.advanceTimersByTime(5999));
    expect(screen.getByRole('button', { name: '되돌리기' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole('button', { name: '되돌리기' })).toBeNull();
  });

  it('동시에 1개만 — 새 토스트가 이전 것을 대체하고 시간도 새로 센다', () => {
    const show = setup();
    show({ message: '첫 번째' });
    act(() => vi.advanceTimersByTime(3000));
    show({ message: '두 번째' });
    const region = screen.getByRole('status');
    expect(region).not.toHaveTextContent('첫 번째');
    expect(region).toHaveTextContent('두 번째');
    expect(region.querySelectorAll('[data-slot="toast"]')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(3000));
    expect(region).toHaveTextContent('두 번째');
  });

  it('마우스를 올리면 멈추고, 떠나면 남은 시간만큼 뒤 사라진다', () => {
    const show = setup();
    show({ message: '저장했어요' });
    act(() => vi.advanceTimersByTime(3000));
    const toast = screen.getByText('저장했어요').closest('[data-slot="toast"]')!;
    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByRole('status')).toHaveTextContent('저장했어요');
    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(999));
    expect(screen.getByRole('status')).toHaveTextContent('저장했어요');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('동작을 누르면 실행하고 닫는다', () => {
    const onAction = vi.fn();
    const show = setup();
    show({
      message: '불러오지 못했어요',
      tone: 'danger',
      action: { label: '다시 시도', onAction },
    });
    const toast = screen.getByText('불러오지 못했어요').closest('[data-slot="toast"]');
    expect(toast).toHaveAttribute('data-tone', 'danger');
    const button = screen.getByRole('button', { name: '다시 시도' });
    fireEvent.pointerDown(button, { pointerType: 'mouse' });
    fireEvent.pointerUp(button, { pointerType: 'mouse' });
    fireEvent.click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  function press(button: HTMLElement) {
    fireEvent.pointerDown(button, { pointerType: 'mouse' });
    fireEvent.pointerUp(button, { pointerType: 'mouse' });
    fireEvent.click(button);
  }

  it('동작 콜백에서 새 토스트를 띄우면 새 토스트가 남는다 (닫기가 새 토스트를 지우지 않음)', () => {
    const show = setup();
    show({
      message: '삭제했어요',
      action: {
        label: '되돌리기',
        onAction: () => holder.api?.show({ message: '되돌렸어요' }),
      },
    });
    press(screen.getByRole('button', { name: '되돌리기' }));
    expect(screen.getByRole('status')).toHaveTextContent('되돌렸어요');
    // 새 토스트는 자기 시간(4초)대로 사라진다
    act(() => vi.advanceTimersByTime(3999));
    expect(screen.getByRole('status')).toHaveTextContent('되돌렸어요');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('이전 토스트의 시간 초과가 대체된 새 토스트를 지우지 않는다', () => {
    const show = setup();
    show({ message: '첫 번째' });
    act(() => vi.advanceTimersByTime(3999));
    show({ message: '두 번째' });
    act(() => vi.advanceTimersByTime(10));
    expect(screen.getByRole('status')).toHaveTextContent('두 번째');
  });

  it('동작이 예외를 던져도 토스트는 닫힌다', () => {
    const show = setup();
    show({
      message: '불러오지 못했어요',
      action: {
        label: '다시 시도',
        onAction: () => {
          throw new Error('실패');
        },
      },
    });
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      errors.push(e.error);
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    try {
      press(screen.getByRole('button', { name: '다시 시도' }));
    } catch {
      // 이벤트 처리기 예외는 환경에 따라 여기로 올 수 있다
    }
    window.removeEventListener('error', onError);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('키보드 포커스가 토스트 안에 있으면 멈춘다', () => {
    const show = setup();
    show({ message: '삭제했어요', action: { label: '되돌리기', onAction: () => {} } });
    const button = screen.getByRole('button', { name: '되돌리기' });
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(20000));
    expect(screen.getByRole('status')).toHaveTextContent('삭제했어요');
    act(() => button.blur());
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('Provider 밖에서 useToast를 쓰면 알려준다', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Capture />)).toThrow('ToastProvider');
    spy.mockRestore();
  });
});
