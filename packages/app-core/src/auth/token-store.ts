/**
 * access 토큰 메모리 보관 (00-common 7.1 — localStorage·쿠키에 두지 않는다, 화면 렌더링에 쓰지 않는다).
 * 클라이언트는 토큰을 해석(decode)하지 않는다. 활성 학원·역할은 세션 응답에서 얻는다.
 */
export interface TokenStore {
  getAccessToken(): string | null;
  setAccessToken(token: string): void;
  clear(): void;
  /**
   * 이 페이지에서 로그인(또는 시작 재발급)에 한 번이라도 성공했는지.
   * L-S8 "사용 중 재발급 실패"의 기준 (00-layout 4장 L-S8 표시 시점 🔧)
   */
  hasSignedInThisPage(): boolean;
}

export function createTokenStore(): TokenStore {
  let accessToken: string | null = null;
  let signedIn = false;
  return {
    getAccessToken: () => accessToken,
    setAccessToken(token) {
      accessToken = token;
      signedIn = true;
    },
    clear() {
      accessToken = null;
    },
    hasSignedInThisPage: () => signedIn,
  };
}
