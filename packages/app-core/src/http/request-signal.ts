/**
 * 요청 하나의 중단 신호 — 시간 초과(타이머)와 호출자 취소(쿼리 취소 등)를 AbortController 하나로 묶는다.
 *
 * `AbortSignal.any([호출자 신호, AbortSignal.timeout(ms)])`를 쓰지 않는 이유 (tester C1-4 B-3):
 * WebKit(Safari·iOS 웹뷰)은 fetch에 넘긴 결합 신호를 JS에서 붙잡지 않으면 GC로 거둬 가고,
 * 그러면 원본 시간 초과 신호가 울려도 요청이 끊기지 않는다(끝없는 "불러오는 중"·"확인 중").
 * 여기서는 타이머 콜백과 호출자 리스너가 컨트롤러를 직접 붙잡으므로 브라우저 GC 동작에 기대지 않는다.
 *
 * 요청·본문 읽기가 끝나면(성공·실패·시간 초과·취소 모두) `dispose()`로 타이머와 리스너를 정리한다.
 */
export interface RequestSignal {
  /** fetch에 넘길 신호 */
  readonly signal: AbortSignal;
  /**
   * 시간 초과로 끊었는지. 오류 이름으로 판단하지 않는다 — Safari는 끊긴 fetch를 TimeoutError가 아니라
   * AbortError로 거부한다(tester C1-4 ⚪-9)
   */
  readonly timedOut: boolean;
  /** 타이머·호출자 리스너 정리 (여러 번 불러도 됨) */
  dispose(): void;
}

export function createRequestSignal(timeoutMs: number, callerSignal?: AbortSignal): RequestSignal {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const dispose = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    callerSignal?.removeEventListener('abort', onCallerAbort);
  };
  // 호출자가 취소하면 그 이유 그대로 끊는다 (AbortSignal.any와 같음 — fetch는 호출자 reason으로 거부)
  function onCallerAbort() {
    dispose();
    controller.abort(callerSignal?.reason);
  }

  if (callerSignal?.aborted) {
    controller.abort(callerSignal.reason);
  } else {
    timer = setTimeout(() => {
      timedOut = true;
      dispose();
      // 이유는 AbortSignal.timeout과 같은 모양 (오류의 cause로만 남는다)
      controller.abort(new DOMException('signal timed out', 'TimeoutError'));
    }, timeoutMs);
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
  }

  return {
    signal: controller.signal,
    get timedOut() {
      return timedOut;
    },
    dispose,
  };
}
