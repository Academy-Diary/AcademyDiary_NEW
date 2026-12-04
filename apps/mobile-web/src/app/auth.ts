/**
 * 앱 시작 흐름 (00-common 17.1-3): 메모리 토큰이 없으면 재발급(웹 = 쿠키) → 세션.
 * 시작은 한 번만 하고 결과를 기억한다. 시작이 오류(네트워크·5xx)로 끝나면 기억하지 않아 [다시 시도]에서 다시 한다.
 */
import type { ApiClient, StartResult } from '@academy/app-core';

export interface AuthController {
  /** 시작 재발급을 (한 번만) 하고 결과를 돌려준다 */
  ensureStarted(): Promise<StartResult>;
  /** 메모리에 access 토큰이 있는가 (로그인 상태) */
  isSignedIn(): boolean;
  /** 시작 결과를 잊는다 — [다시 시도] */
  reset(): void;
}

export function createAuthController(api: ApiClient): AuthController {
  let started: Promise<StartResult> | null = null;
  return {
    ensureStarted() {
      started ??= api.start().catch((error: unknown) => {
        started = null;
        throw error;
      });
      return started;
    },
    isSignedIn: () => api.tokens.getAccessToken() !== null,
    reset() {
      started = null;
    },
  };
}
