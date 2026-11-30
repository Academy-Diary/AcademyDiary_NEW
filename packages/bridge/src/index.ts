/**
 * 모바일 웹(apps/mobile-web) ↔ Expo 셸(apps/mobile) 간 메시지 규약.
 * 웹 → 셸: window.ReactNativeWebView.postMessage(JSON.stringify(request))
 * 셸 → 웹: webView.injectJavaScript(`window.dispatchEvent(new MessageEvent('message', { data: ... }))`)
 */

export const BRIDGE_VERSION = 1;

/** 웹이 셸에 요청하는 기능 */
export type BridgeRequest =
  | { id: string; type: 'push.getToken' }
  | { id: string; type: 'qr.scan' }
  | { id: string; type: 'location.getCurrent' }
  | { id: string; type: 'secureStore.get'; key: string }
  | { id: string; type: 'secureStore.set'; key: string; value: string }
  | { id: string; type: 'secureStore.delete'; key: string }
  | { id: string; type: 'external.open'; url: string };

/** 요청 type별 성공 응답 데이터 */
export interface BridgeResultMap {
  'push.getToken': { token: string | null };
  'qr.scan': { data: string } | { canceled: true };
  'location.getCurrent': { latitude: number; longitude: number; accuracy: number | null };
  'secureStore.get': { value: string | null };
  'secureStore.set': null;
  'secureStore.delete': null;
  'external.open': null;
}

export type BridgeResponse<T extends BridgeRequest['type'] = BridgeRequest['type']> =
  | { id: string; type: T; ok: true; result: BridgeResultMap[T] }
  | { id: string; type: T; ok: false; error: string };

/** 셸이 웹에 먼저 보내는 이벤트 (요청 없이) */
export type BridgeEvent =
  { event: 'push.opened'; data: Record<string, unknown> } | { event: 'app.resumed' };

export type ShellToWebMessage = BridgeResponse | BridgeEvent;

export const isBridgeEvent = (msg: ShellToWebMessage): msg is BridgeEvent => 'event' in msg;
