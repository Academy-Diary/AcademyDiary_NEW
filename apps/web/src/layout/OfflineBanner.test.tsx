import { RECONNECTED_BANNER_MS } from '@academy/app-core';
import { onlineManager } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OfflineBanner } from './OfflineBanner.tsx';

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe('L-S7 네트워크 끊김 배너', () => {
  it('끊기면 warning, 돌아오면 "다시 연결됐어요" 2초 뒤 사라진다', () => {
    vi.useFakeTimers();
    render(<OfflineBanner />);
    expect(screen.queryByText(/인터넷 연결이 끊겼어요/)).not.toBeInTheDocument();
    act(() => onlineManager.setOnline(false));
    expect(
      screen.getByText('인터넷 연결이 끊겼어요. 연결되면 자동으로 다시 불러올게요.'),
    ).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    expect(screen.getByText('다시 연결됐어요')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(RECONNECTED_BANNER_MS));
    expect(screen.queryByText('다시 연결됐어요')).not.toBeInTheDocument();
  });
});
