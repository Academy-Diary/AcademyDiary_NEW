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

/**
 * 로그아웃 때 refresh 삭제가 실패했다는 표시 (사용자 결정 S-2, 2026-12-03). 값은 표시뿐이라 토큰·개인정보를 담지 않는다.
 * 표시가 있으면 다음 재발급(앱 시작)은 저장된 refresh를 쓰지 않고 지운 뒤 로그인 화면으로 간다.
 * secureStore와 따로 실패하는 곳에 둔다(mobile-web M1: 웹뷰 localStorage — 브리지·셸 변경 없음). 동기 API, 실패하면 throw해도 된다.
 */
export interface SignOutMarker {
  set(): void;
  isSet(): boolean;
  clear(): void;
}

export type RefreshTransportConfig =
  | { kind: typeof RefreshTransport.COOKIE }
  | {
      kind: typeof RefreshTransport.BODY;
      storage: RefreshTokenStorage;
      signOutMarker?: SignOutMarker;
    };

export const cookieTransport: RefreshTransportConfig = { kind: RefreshTransport.COOKIE };

export function bodyTransport(
  storage: RefreshTokenStorage,
  signOutMarker?: SignOutMarker,
): RefreshTransportConfig {
  return { kind: RefreshTransport.BODY, storage, signOutMarker };
}
