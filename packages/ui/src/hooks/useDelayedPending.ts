import { useEffect, useState } from 'react';

/** 첫 로딩 표시를 늦추는 기준 시간 — 300ms 안에 끝나면 스켈레톤을 보이지 않는다 (design-system 7.14) */
export const PENDING_DELAY_MS = 300;

/**
 * `isPending`이 `delayMs` 이상 계속될 때만 true를 돌려준다(깜빡임 방지).
 * - 로딩이 끝나면 즉시 false, 다음 로딩은 다시 `delayMs`를 기다린다.
 * - 이미 보이는 중에 `delayMs`가 바뀌어도 다시 숨기지 않는다.
 */
export function useDelayedPending(isPending: boolean, delayMs: number = PENDING_DELAY_MS): boolean {
  const [show, setShow] = useState(false);
  const [prevPending, setPrevPending] = useState(isPending);

  // 로딩이 끝나는 순간에만 되돌린다 (렌더 중 상태 조정 — 효과 안에서 매번 갱신하지 않음)
  if (prevPending !== isPending) {
    setPrevPending(isPending);
    if (!isPending && show) setShow(false);
  }

  useEffect(() => {
    if (!isPending || show) return;
    const timer = setTimeout(() => setShow(true), delayMs);
    return () => clearTimeout(timer);
  }, [isPending, show, delayMs]);

  return isPending && show;
}
