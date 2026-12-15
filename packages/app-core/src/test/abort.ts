// 중단 신호 테스트 도구 (tester C1-4 B-3): 요청이 끝난 뒤 호출자 신호에 리스너가 남는지 센다
import { vi } from 'vitest';

/** 호출자 신호(쿼리 취소 신호 흉내) + 지금 붙어 있는 abort 리스너 수 (removeEventListener로 뗀 것은 뺀다) */
export function trackedCaller() {
  const controller = new AbortController();
  const add = vi.spyOn(controller.signal, 'addEventListener');
  const remove = vi.spyOn(controller.signal, 'removeEventListener');
  const listenerCount = () => {
    const removed = new Set(
      remove.mock.calls.filter(([type]) => type === 'abort').map(([, listener]) => listener),
    );
    return add.mock.calls.filter(([type, listener]) => type === 'abort' && !removed.has(listener))
      .length;
  };
  return { controller, signal: controller.signal, listenerCount };
}
