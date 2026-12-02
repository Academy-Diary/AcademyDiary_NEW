/**
 * 온라인 상태 (L-S7 네트워크 끊김 배너). TanStack Query의 onlineManager를 단일 기준으로 쓴다
 * → 배너와 쿼리 일시 정지·재개가 같은 신호를 본다.
 */
import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/** 다시 연결됐을 때 success 배너를 보여주는 시간 (00-layout 4장 "2초") */
export const RECONNECTED_BANNER_MS = 2000;

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
    () => true,
  );
}
