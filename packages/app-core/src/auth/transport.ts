/**
 * refresh 토큰 전달 방식 (00-common 7.2).
 * - COOKIE: 웹·셸 밖 모바일 웹. refresh는 httpOnly 쿠키라 JS가 다루지 않는다.
 * - BODY: 셸 안 모바일 웹. 응답 본문의 refresh를 **즉시** 셸 secureStore에 저장하고, 재발급 때 본문으로 보낸다.
 *   secureStore 접근은 브리지(callShell)라서 앱이 저장소 어댑터를 주입한다(app-core는 브리지를 모른다).
 */
import { RefreshTransport } from '@academy/shared';

/** 셸 secureStore 어댑터 (mobile-web이 callShell로 구현 — PR C) */
export interface RefreshTokenStorage {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  delete(): Promise<void>;
}

export type RefreshTransportConfig =
  | { kind: typeof RefreshTransport.COOKIE }
  | { kind: typeof RefreshTransport.BODY; storage: RefreshTokenStorage };

export const cookieTransport: RefreshTransportConfig = { kind: RefreshTransport.COOKIE };

export function bodyTransport(storage: RefreshTokenStorage): RefreshTransportConfig {
  return { kind: RefreshTransport.BODY, storage };
}
