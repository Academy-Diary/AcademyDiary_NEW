import { useSyncExternalStore } from 'react';

/** CSS 미디어 쿼리 일치 여부 (브레이크포인트별로 다른 구조를 그릴 때만 — 크기 차이는 CSS로) */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
