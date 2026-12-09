import { RECONNECTED_BANNER_MS } from '@academy/app-core';
import { onlineManager } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderMobile as render } from '../test/render.tsx';
import { OfflineBanner } from './OfflineBanner.tsx';

const OFFLINE = '인터넷 연결이 끊겼어요. 연결되면 자동으로 다시 불러올게요.';
const RECONNECTED = '다시 연결됐어요';

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe('L-S7 네트워크 끊김 배너 (모바일)', () => {
  it('끊기면 warning, 돌아오면 "다시 연결됐어요" 2초 뒤 사라진다', () => {
    vi.useFakeTimers();
    render(<OfflineBanner />);
    // 라이브 영역은 처음부터 있다(배너만 바뀜)
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    act(() => onlineManager.setOnline(false));
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    expect(screen.getByText(RECONNECTED)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(RECONNECTED_BANNER_MS));
    expect(screen.queryByText(RECONNECTED)).not.toBeInTheDocument();
  });

  it('2초 안에 다시 끊겼다 연결되면 마지막 연결부터 2초를 센다 (이전 타이머가 남지 않음)', () => {
    vi.useFakeTimers();
    render(<OfflineBanner />);
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    act(() => vi.advanceTimersByTime(1000));
    act(() => onlineManager.setOnline(false));
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    act(() => vi.advanceTimersByTime(RECONNECTED_BANNER_MS - 100));
    expect(screen.getByText(RECONNECTED)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByText(RECONNECTED)).not.toBeInTheDocument();
  });

  it('처음부터 오프라인으로 마운트 → 끊김 배너, 연결되면 "다시 연결됐어요" 2초', () => {
    vi.useFakeTimers();
    onlineManager.setOnline(false);
    render(<OfflineBanner />);
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    expect(screen.getByText(RECONNECTED)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(RECONNECTED_BANNER_MS));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
