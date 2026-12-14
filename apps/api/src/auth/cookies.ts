/**
 * refresh 쿠키 `ad_rt` 설정·삭제 (01-auth 2.3, 00-common 7.2).
 *
 * - 속성: `HttpOnly`, `Secure`(`AUTH_COOKIE_SECURE=false`면 끔 — 개발 전용), `SameSite=Strict`, `Path=/api/v1/auth`, `Max-Age` = refresh 수명(초).
 * - 쓰기는 Nest 12 내장 `httpAdapter.setCookie`/`clearCookie`(`maxAge`는 **초**, 값·속성은 RFC 6265 검사). 삭제는 설정과 같은 `Path`여야 브라우저가 지운다.
 * - 읽기는 컨트롤러에서 Nest 내장 `@Cookies(REFRESH_COOKIE_NAME)` — `cookie-parser` 없이 `Cookie` 헤더를 파싱한다(같은 이름은 첫 값).
 *   읽은 값은 그대로 믿지 않고 `isRefreshTokenFormat()`으로 형식부터 확인한다.
 * - 쿠키 값(refresh 원문)을 로그·오류 메시지에 넣지 않는다.
 */
import { type CookieSerializeOptions, Inject, Injectable } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

import { API_PREFIX } from '../app.setup.js';
import { AppConfig } from '../config/app-config.js';

export const REFRESH_COOKIE_NAME = 'ad_rt';
/** 재발급·로그아웃 요청에만 붙도록 (다른 API 요청에 쿠키가 실리지 않게) */
export const REFRESH_COOKIE_PATH = `/${API_PREFIX}/auth`;

/** 설정·삭제가 같은 값을 쓰는 속성 (`Path`가 다르면 삭제가 안 된다) */
export function refreshCookieOptions(secure: boolean): CookieSerializeOptions {
  return { httpOnly: true, secure, sameSite: 'strict', path: REFRESH_COOKIE_PATH };
}

@Injectable()
export class RefreshCookie {
  readonly #secure: boolean;

  constructor(
    @Inject(HttpAdapterHost) private readonly adapterHost: HttpAdapterHost,
    @Inject(AppConfig) config: AppConfig,
  ) {
    this.#secure = config.auth.cookieSecure;
  }

  /** 로그인·재발급(COOKIE) 성공: refresh 원문을 `Max-Age` = 수명(초, 정수)으로 */
  set(response: unknown, token: string, maxAgeSeconds: number): void {
    this.adapterHost.httpAdapter.setCookie(response, REFRESH_COOKIE_NAME, token, {
      ...refreshCookieOptions(this.#secure),
      maxAge: maxAgeSeconds,
    });
  }

  /** 로그아웃·재발급 401: `Max-Age=0` (+ 과거 `Expires`) */
  clear(response: unknown): void {
    this.adapterHost.httpAdapter.clearCookie(response, REFRESH_COOKIE_NAME, refreshCookieOptions(this.#secure));
  }
}
