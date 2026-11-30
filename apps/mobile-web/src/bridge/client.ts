import type { BridgeRequest, BridgeResultMap, ShellToWebMessage } from '@academy/bridge';
import { isBridgeEvent } from '@academy/bridge';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

type RequestType = BridgeRequest['type'];
type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

const pending = new Map<string, Pending>();
let seq = 0;

/** Expo 셸의 웹뷰 안에서 실행 중인지 (일반 브라우저에서는 false) */
export const isInShell = () => typeof window !== 'undefined' && !!window.ReactNativeWebView;

window.addEventListener('message', (e: MessageEvent) => {
  let msg: ShellToWebMessage;
  try {
    msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
  } catch {
    return;
  }
  if (!msg || isBridgeEvent(msg) || !('id' in msg)) return;
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  if (msg.ok) p.resolve(msg.result);
  else p.reject(new Error(msg.error));
});

/** 셸에 네이티브 기능을 요청한다. 예: `await callShell({ type: 'qr.scan' })` */
export function callShell<T extends RequestType>(
  req: Omit<Extract<BridgeRequest, { type: T }>, 'id'>,
): Promise<BridgeResultMap[T]> {
  if (!isInShell()) return Promise.reject(new Error('앱(셸) 밖에서는 사용할 수 없는 기능입니다.'));
  const id = `${Date.now()}-${seq++}`;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    window.ReactNativeWebView!.postMessage(JSON.stringify({ ...req, id }));
  });
}
