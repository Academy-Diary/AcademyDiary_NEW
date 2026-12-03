import type { INestApplication } from '@nestjs/common';

import { configureApp, resolveCorsOrigins, resolveTrustProxy } from './app.setup.js';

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
      settings: new Map<string, unknown>(),
    };
    const expressApp = { set: vi.fn((name: string, value: unknown) => calls.settings.set(name, value)) };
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
      getHttpAdapter: vi.fn(() => ({ getInstance: () => expressApp })),
    };
    return { app: app as unknown as INestApplication, calls, raw: app };
  }

  it('정규화 안 된 값을 넘겨도 두 곳에 같은 정규화 목록', () => {
    const { app, calls } = fakeApp();
    configureApp(app, { corsOrigins: ['HTTP://LocalHost:5173', 'http://localhost:5173', 'https://App.example:443'], trustProxy: false });
    const expected = ['http://localhost:5173', 'https://app.example'];
    expect(calls.csrf).toEqual({ trustedOrigins: expected });
    expect(calls.cors).toMatchObject({ origin: expected });
  });

  it('형식이 틀리면 아무것도 등록하기 전에 실패', () => {
    const { app, raw } = fakeApp();
    expect(() => configureApp(app, { corsOrigins: ['*'], trustProxy: false })).toThrow(/corsOrigins 1번째 항목/);
    expect(raw.use).not.toHaveBeenCalled();
    expect(raw.enableCors).not.toHaveBeenCalled();
  });
});

describe('configureApp — trust proxy (01-auth 6.3)', () => {
  function fakeApp() {
    const set = vi.fn();
    const app = {
      use: vi.fn(),
      useSecurityHeaders: vi.fn(),
      enableCsrfProtection: vi.fn(),
      enableCors: vi.fn(),
      setGlobalPrefix: vi.fn(),
      useGlobalFilters: vi.fn(),
      useGlobalPipes: vi.fn(),
      useGlobalInterceptors: vi.fn(),
      get: vi.fn(() => ({})),
      getHttpAdapter: vi.fn(() => ({ getInstance: () => ({ set }) })),
    };
    return { app: app as unknown as INestApplication, set, raw: app };
  }

  it.each([
    [false, false],
    ['loopback', 'loopback'],
    [1, 1],
    [['10.0.0.1', '10.1.0.0/16'], ['10.0.0.1', '10.1.0.0/16']],
  ] as const)('%j → Express set(trust proxy, %j)', (value, expected) => {
    const { app, set } = fakeApp();
    configureApp(app, { corsOrigins: [], trustProxy: value });
    expect(set).toHaveBeenCalledWith('trust proxy', expected);
  });

  it('true·0·6홉·빈 배열·틀린 주소는 아무것도 등록하기 전에 실패 (값 없음)', () => {
    for (const bad of [true, 0, 6, [], ['SECRET-host'], ['10.0.0.0/0']]) {
      const { app, raw, set } = fakeApp();
      expect(() => configureApp(app, { corsOrigins: [], trustProxy: bad as never })).toThrow(/^trustProxy: /);
      expect(raw.use).not.toHaveBeenCalled();
      expect(set).not.toHaveBeenCalled();
    }
    // 던지지 않으면 실패하도록 (QA I-1)
    expect(() => resolveTrustProxy(['SECRET-host'] as never)).toThrow(expect.objectContaining({ message: expect.not.stringContaining('SECRET') }));
    expect(() => resolveTrustProxy(['0.0.0.0/1', '128.0.0.0/1'])).toThrow(/^trustProxy: /);
  });

  it('배열은 복사본을 넘긴다 (설정 객체를 Express가 공유하지 않게)', () => {
    const list = ['10.0.0.1'] as const;
    const resolved = resolveTrustProxy(list);
    expect(resolved).toEqual(['10.0.0.1']);
    expect(resolved).not.toBe(list);
  });
});
