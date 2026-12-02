import type { INestApplication } from '@nestjs/common';

import { configureApp, resolveCorsOrigins } from './app.setup.js';

describe('resolveCorsOrigins (agy B4 #4)', () => {
  it('정규화·중복 제거한 목록을 돌려준다', () => {
    expect(resolveCorsOrigins(['HTTP://LocalHost:5173', 'http://localhost:5173', 'https://app.example:443'])).toEqual([
      'http://localhost:5173',
      'https://app.example',
    ]);
  });

  it('형식이 틀리면 위치만 알리고 값은 넣지 않는다', () => {
    expect(() => resolveCorsOrigins(['http://ok.example', 'http://SECRET.example/path'])).toThrow(/^corsOrigins 2번째 항목: /);
    try {
      resolveCorsOrigins(['http://ok.example', 'http://SECRET.example/path']);
    } catch (error) {
      expect(String((error as Error).message)).not.toContain('SECRET');
    }
  });
});

describe('configureApp — CORS·CSRF가 같은 정규화 목록을 쓴다', () => {
  function fakeApp() {
    const calls = {
      csrf: undefined as unknown,
      cors: undefined as unknown,
    };
    const app = {
      use: vi.fn(),
      useSecurityHeaders: vi.fn(),
      enableCsrfProtection: vi.fn((options: unknown) => {
        calls.csrf = options;
      }),
      enableCors: vi.fn((options: unknown) => {
        calls.cors = options;
      }),
      setGlobalPrefix: vi.fn(),
      useGlobalFilters: vi.fn(),
      useGlobalPipes: vi.fn(),
      useGlobalInterceptors: vi.fn(),
      get: vi.fn(() => ({})),
    };
    return { app: app as unknown as INestApplication, calls, raw: app };
  }

  it('정규화 안 된 값을 넘겨도 두 곳에 같은 정규화 목록', () => {
    const { app, calls } = fakeApp();
    configureApp(app, { corsOrigins: ['HTTP://LocalHost:5173', 'http://localhost:5173', 'https://App.example:443'] });
    const expected = ['http://localhost:5173', 'https://app.example'];
    expect(calls.csrf).toEqual({ trustedOrigins: expected });
    expect(calls.cors).toMatchObject({ origin: expected });
  });

  it('형식이 틀리면 아무것도 등록하기 전에 실패', () => {
    const { app, raw } = fakeApp();
    expect(() => configureApp(app, { corsOrigins: ['*'] })).toThrow(/corsOrigins 1번째 항목/);
    expect(raw.use).not.toHaveBeenCalled();
    expect(raw.enableCors).not.toHaveBeenCalled();
  });
});
