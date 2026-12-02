import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PENDING_DELAY_MS, useDelayedPending } from '../../hooks/useDelayedPending.ts';
import { Spinner } from '../Spinner/Spinner.tsx';
import { Skeleton, SkeletonGroup } from './Skeleton.tsx';

describe('useDelayedPending (300ms 규칙)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('기준 시간은 300ms', () => {
    expect(PENDING_DELAY_MS).toBe(300);
  });

  it('300ms 전에는 false, 300ms가 지나면 true', () => {
    const { result } = renderHook(() => useDelayedPending(true));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(299));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it('300ms 안에 끝나면 한 번도 true가 되지 않는다', () => {
    const seen: boolean[] = [];
    const { rerender } = renderHook(({ pending }) => seen.push(useDelayedPending(pending)), {
      initialProps: { pending: true },
    });
    act(() => vi.advanceTimersByTime(200));
    rerender({ pending: false });
    act(() => vi.advanceTimersByTime(500));
    expect(seen).not.toContain(true);
  });

  it('끝나면 즉시 false, 다음 로딩도 다시 300ms를 기다린다', () => {
    const { result, rerender } = renderHook(({ pending }) => useDelayedPending(pending), {
      initialProps: { pending: true },
    });
    act(() => vi.advanceTimersByTime(300));
    expect(result.current).toBe(true);
    rerender({ pending: false });
    expect(result.current).toBe(false);
    rerender({ pending: true });
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(300));
    expect(result.current).toBe(true);
  });
});

describe('useDelayedPending — delayMs 변경', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('이미 보이는 중에 delayMs가 바뀌어도 다시 숨기지 않는다', () => {
    const { result, rerender } = renderHook(({ delay }) => useDelayedPending(true, delay), {
      initialProps: { delay: 300 },
    });
    act(() => vi.advanceTimersByTime(300));
    expect(result.current).toBe(true);
    rerender({ delay: 1000 });
    expect(result.current).toBe(true);
  });

  it('끝난 뒤에도 불필요하게 다시 그리지 않는다', () => {
    let renders = 0;
    const { rerender } = renderHook(
      ({ pending }) => {
        renders += 1;
        return useDelayedPending(pending);
      },
      { initialProps: { pending: false } },
    );
    act(() => vi.advanceTimersByTime(1000));
    rerender({ pending: false });
    expect(renders).toBe(2);
  });
});

describe('Skeleton', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('막대는 장식으로 숨긴다', () => {
    const { container } = render(<Skeleton width={120} height={20} />);
    const bar = container.querySelector('[data-slot="skeleton"]');
    expect(bar).toHaveAttribute('aria-hidden', 'true');
    expect(bar).toHaveStyle({ width: '120px', height: '20px' });
  });

  it('원형은 높이를 주지 않으면 폭과 같다', () => {
    const { container } = render(<Skeleton shape="circle" width={32} />);
    expect(container.querySelector('[data-slot="skeleton"]')).toHaveStyle({
      width: '32px',
      height: '32px',
    });
  });

  it('SkeletonGroup: status 영역은 처음부터 비어 있고, 300ms 뒤 스켈레톤과 "불러오는 중"이 들어간다', () => {
    const { container } = render(
      <SkeletonGroup isPending>
        <Skeleton />
      </SkeletonGroup>,
    );
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    expect(container.querySelector('[data-slot="skeleton"]')).toBeNull();
    act(() => vi.advanceTimersByTime(300));
    // 같은 영역(새로 생기지 않음)에 글자만 바뀐다
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('불러오는 중');
    expect(status.parentElement).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
  });

  it('SkeletonGroup은 로딩이 아니면 스켈레톤을 그리지 않는다', () => {
    const { container } = render(
      <SkeletonGroup isPending={false}>
        <Skeleton />
      </SkeletonGroup>,
    );
    act(() => vi.advanceTimersByTime(1000));
    expect(container.querySelector('[data-slot="skeleton"]')).toBeNull();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

describe('Spinner', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('status 영역을 빈 채로 먼저 그리고, 잠시 뒤 "불러오는 중"을 채운다', () => {
    render(<Spinner size={32} />);
    const status = screen.getByRole('status');
    expect(status).not.toHaveTextContent('불러오는 중');
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('불러오는 중');
  });

  it('decorative면 스크린리더에 읽히지 않는다', () => {
    const { container } = render(<Spinner decorative />);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole('status')).toBeNull();
    expect(container).not.toHaveTextContent('불러오는 중');
  });
});
