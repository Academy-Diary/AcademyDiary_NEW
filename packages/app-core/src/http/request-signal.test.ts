// 요청 중단 신호 (tester C1-4 B-3): 시간 초과·호출자 취소를 AbortController 하나로 — 끝나면 타이머·리스너 정리
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { trackedCaller } from '../test/abort.js';
import { createRequestSignal } from './request-signal.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('createRequestSignal', () => {
  it('정한 시간이 지나야 TimeoutError 이유로 끊고 timedOut = true, 타이머·리스너가 남지 않는다', () => {
    const caller = trackedCaller();
    const deadline = createRequestSignal(1000, caller.signal);
    expect(caller.listenerCount()).toBe(1);
    vi.advanceTimersByTime(999);
    expect(deadline.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(deadline.signal.aborted).toBe(true);
    expect(deadline.timedOut).toBe(true);
    expect((deadline.signal.reason as Error).name).toBe('TimeoutError');
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });

  it('호출자가 취소하면 호출자 이유 그대로 끊고(timedOut = false) 타이머를 지운다', () => {
    const caller = trackedCaller();
    const deadline = createRequestSignal(1000, caller.signal);
    const reason = new Error('쿼리 취소');
    caller.controller.abort(reason);
    expect(deadline.signal.aborted).toBe(true);
    expect(deadline.signal.reason).toBe(reason);
    expect(deadline.timedOut).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });

  it('이미 취소된 호출자 신호면 바로 끊고 타이머·리스너를 만들지 않는다', () => {
    const caller = trackedCaller();
    caller.controller.abort();
    const deadline = createRequestSignal(1000, caller.signal);
    expect(deadline.signal.aborted).toBe(true);
    expect(deadline.signal.reason).toBe(caller.signal.reason);
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
  });

  it('dispose: 타이머와 호출자 리스너를 떼고, 그 뒤 호출자가 취소해도 영향이 없다 (여러 번 불러도 됨)', () => {
    const caller = trackedCaller();
    const deadline = createRequestSignal(1000, caller.signal);
    deadline.dispose();
    deadline.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(caller.listenerCount()).toBe(0);
    caller.controller.abort();
    vi.advanceTimersByTime(5000);
    expect(deadline.signal.aborted).toBe(false);
    expect(deadline.timedOut).toBe(false);
  });

  it('호출자 신호가 없어도 시간 초과가 걸린다 (재발급 요청)', () => {
    const deadline = createRequestSignal(1000);
    vi.advanceTimersByTime(1000);
    expect(deadline.timedOut).toBe(true);
    expect(deadline.signal.aborted).toBe(true);
  });

  it('결합 신호(AbortSignal.any·timeout)를 쓰지 않는다 — WebKit이 fetch에 넘긴 결합 신호를 GC로 거둬 시간 초과가 걸리지 않음', () => {
    const any = vi.spyOn(AbortSignal, 'any');
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const caller = trackedCaller();
    const deadline = createRequestSignal(1000, caller.signal);
    expect(deadline.signal).not.toBe(caller.signal);
    expect(any).not.toHaveBeenCalled();
    expect(timeout).not.toHaveBeenCalled();
  });
});
