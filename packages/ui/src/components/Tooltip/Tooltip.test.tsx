import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button.tsx';
import { TOOLTIP_CLOSE_DELAY_MS, TOOLTIP_DELAY_MS, Tooltip, TooltipTrigger } from './Tooltip.tsx';

describe('Tooltip 시간 (design-system 7.17)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('기본값은 열림 500ms·닫힘 0ms', () => {
    expect(TOOLTIP_DELAY_MS).toBe(500);
    expect(TOOLTIP_CLOSE_DELAY_MS).toBe(0);
  });

  it('마우스를 올리고 500ms 뒤 열리고, 벗어나면 즉시 닫힌다', () => {
    render(
      <TooltipTrigger>
        <Button variant="tertiary">알림</Button>
        <Tooltip>알림</Tooltip>
      </TooltipTrigger>,
    );
    const button = screen.getByRole('button', { name: '알림' });
    fireEvent.pointerMove(button, { pointerType: 'mouse' });
    fireEvent.pointerEnter(button, { pointerType: 'mouse' });
    fireEvent.mouseEnter(button);
    act(() => vi.advanceTimersByTime(499));
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.pointerLeave(button, { pointerType: 'mouse' });
    fireEvent.mouseLeave(button);
    act(() => vi.advanceTimersByTime(0));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
