import type { HttpAdapterHost } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';

import type { AppConfig } from '../config/app-config.js';
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH, RefreshCookie } from './cookies.js';

/** 실제 Express 어댑터의 직렬화 결과(`Set-Cookie` 값)를 받는다 */
function cookieFor(secure: boolean) {
  const host = { httpAdapter: new ExpressAdapter() } as unknown as HttpAdapterHost;
  const cookie = new RefreshCookie(host, { auth: { cookieSecure: secure } } as AppConfig);
  const append = vi.fn();
  const response = { append };
  const header = () => append.mock.calls.map(([name, value]) => `${String(name)}: ${String(value)}`);
  return { cookie, response, header };
}

const TOKEN = 'q3Zr8wP0aB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0uVwXY';

describe('RefreshCookie (01-auth 2.3)', () => {
  it('이름·경로 상수', () => {
    expect(REFRESH_COOKIE_NAME).toBe('ad_rt');
    expect(REFRESH_COOKIE_PATH).toBe('/api/v1/auth');
  });

  it('설정: HttpOnly·Secure·SameSite=Strict·Path=/api/v1/auth·Max-Age(초)', () => {
    const { cookie, response, header } = cookieFor(true);
    cookie.set(response, TOKEN, 604_800);
    expect(header()).toEqual([`Set-Cookie: ad_rt=${TOKEN}; Path=/api/v1/auth; Max-Age=604800; HttpOnly; Secure; SameSite=Strict`]);
  });

  it('AUTH_COOKIE_SECURE=false(개발)면 Secure만 빠진다', () => {
    const { cookie, response, header } = cookieFor(false);
    cookie.set(response, TOKEN, 3600);
    expect(header()).toEqual([`Set-Cookie: ad_rt=${TOKEN}; Path=/api/v1/auth; Max-Age=3600; HttpOnly; SameSite=Strict`]);
  });

  it('삭제: 같은 Path·속성 + Max-Age=0·과거 Expires, 값 없음', () => {
    const { cookie, response, header } = cookieFor(true);
    cookie.clear(response);
    const [line] = header();
    expect(line).toMatch(/^Set-Cookie: ad_rt=; Path=\/api\/v1\/auth; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Strict$/);
  });

  it('Max-Age가 정수 초가 아니면(밀리초 실수 등) 쿠키를 쓰지 않고 오류', () => {
    const { cookie, response, header } = cookieFor(true);
    expect(() => cookie.set(response, TOKEN, 1.5)).toThrow(TypeError);
    expect(header()).toEqual([]);
  });
});
