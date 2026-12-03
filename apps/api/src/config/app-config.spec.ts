import { inspect } from 'node:util';

import {
  AppConfigError,
  DEFAULT_CORS_ORIGINS,
  DEFAULT_PORT,
  type Env,
  isTrustedProxyAddress,
  loadAppConfig as loadAppConfigRaw,
  normalizeOrigin,
  normalizeOriginList,
  parseTrustProxy,
} from './app-config.js';

/** 필수 `JWT_ACCESS_SECRET`을 채운 채로 읽는다 (다른 변수 테스트용). 비밀키 자체 테스트는 `loadAppConfigRaw` */
const TEST_SECRET = 'unit-test-secret-SECRET-0123456789abcdef';
const loadAppConfig = (env: Env = {}) => loadAppConfigRaw({ JWT_ACCESS_SECRET: TEST_SECRET, ...env });

function expectConfigError(run: () => unknown): AppConfigError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(AppConfigError);
    return error as AppConfigError;
  }
  throw new Error('AppConfigError가 나지 않음');
}

describe('loadAppConfig', () => {
  it('비밀키 말고 아무것도 없으면 기본값', () => {
    expect(loadAppConfig({})).toEqual({
      port: DEFAULT_PORT,
      corsOrigins: DEFAULT_CORS_ORIGINS,
      logFormat: 'text',
      nodeEnv: 'development',
      trustProxy: false,
      auth: {
        jwtAccessSecret: TEST_SECRET,
        accessTokenTtlSeconds: 900,
        refreshTokenTtlSeconds: { WEB: 604_800, MOBILE: 5_184_000 },
        cookieSecure: true,
      },
    });
  });

  it('빈 문자열·공백만 = 미설정 → 기본값', () => {
    expect(
      loadAppConfig({
        PORT: '',
        CORS_ORIGINS: '   ',
        LOG_FORMAT: ' ',
        NODE_ENV: '',
        ACCESS_TOKEN_TTL_SECONDS: ' ',
        REFRESH_TOKEN_TTL_WEB_SECONDS: '',
        REFRESH_TOKEN_TTL_APP_SECONDS: '',
        AUTH_COOKIE_SECURE: ' ',
        TRUST_PROXY: '',
      }),
    ).toEqual(loadAppConfig({}));
  });

  it('값 해석: 앞뒤 공백 trim', () => {
    expect(loadAppConfig({ PORT: ' 4000 ', LOG_FORMAT: ' json ', NODE_ENV: 'test' })).toMatchObject({
      port: 4000,
      logFormat: 'json',
      nodeEnv: 'test',
    });
  });

  describe('CORS_ORIGINS', () => {
    it('쉼표 구분, 항목 trim, 빈 항목 무시, 정규화(소문자·기본 포트 생략), 중복 제거', () => {
      const config = loadAppConfig({
        CORS_ORIGINS: ' http://localhost:5173 , ,HTTP://LocalHost:5173,https://app.example:443,http://192.168.0.10:5174,',
      });
      expect(config.corsOrigins).toEqual(['http://localhost:5173', 'https://app.example', 'http://192.168.0.10:5174']);
    });

    it('쉼표·공백만 있으면 기본값', () => {
      expect(loadAppConfig({ CORS_ORIGINS: ' , ,' }).corsOrigins).toEqual(DEFAULT_CORS_ORIGINS);
    });

    it('경로·와일드카드·쿼리·계정 정보·다른 스킴 → 기동 실패, 몇 번째 항목인지만 알리고 값은 없음', () => {
      const secret = 'http://user:pw-SECRET@localhost:5173';
      const error = expectConfigError(() =>
        loadAppConfig({ CORS_ORIGINS: `http://ok.example,http://localhost:5173/,*,${secret},ftp://x.example,http://*.example` }),
      );
      expect(error.issues.map((issue) => issue.variable)).toEqual(Array(5).fill('CORS_ORIGINS'));
      expect(error.issues.map((issue) => issue.message.split(':')[0])).toEqual([
        '2번째 항목',
        '3번째 항목',
        '4번째 항목',
        '5번째 항목',
        '6번째 항목',
      ]);
      const dump = inspect(error, { showHidden: true, depth: 10 });
      expect(dump).not.toContain('SECRET');
      expect(dump).not.toContain('ftp://');
      expect(dump).not.toContain('ok.example');
    });

    it('오류 번호는 빈 항목을 포함해 쉼표로 나눈 원래 위치 (QA Y2)', () => {
      const error = expectConfigError(() =>
        loadAppConfig({ CORS_ORIGINS: 'http://ok.example,,https://SECRET.example/path, ,http://@localhost:5173' }),
      );
      expect(error.issues.map((issue) => issue.message.split(':')[0])).toEqual(['3번째 항목', '5번째 항목']);
      expect(inspect(error, { showHidden: true, depth: 10 })).not.toContain('SECRET');
    });

    describe('NODE_ENV=production이면 필수 (agy #1·QA W6)', () => {
      it.each([undefined, '', '   ', ' , ,'])('비어 있으면(%j) localhost 기본값 대신 기동 실패', (cors) => {
        const error = expectConfigError(() => loadAppConfig({ NODE_ENV: 'production', CORS_ORIGINS: cors }));
        expect(error.issues).toEqual([{ variable: 'CORS_ORIGINS', message: expect.stringContaining('production') }]);
      });

      it('NODE_ENV 앞뒤 공백도 production으로 본다', () => {
        expect(expectConfigError(() => loadAppConfig({ NODE_ENV: ' production ' })).issues[0]!.variable).toBe('CORS_ORIGINS');
      });

      it('다른 변수 오류와 함께 모아 알린다', () => {
        const error = expectConfigError(() => loadAppConfig({ NODE_ENV: 'production', PORT: 'x' }));
        expect(error.issues.map((issue) => issue.variable).sort()).toEqual(['CORS_ORIGINS', 'PORT']);
      });

      it('설정하면 그 목록만 (기본값 없음)', () => {
        expect(loadAppConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example' }).corsOrigins).toEqual([
          'https://app.example',
        ]);
      });

      it('development·test·미설정은 지금처럼 기본값', () => {
        for (const nodeEnv of [undefined, 'development', 'test']) {
          expect(loadAppConfig({ NODE_ENV: nodeEnv }).corsOrigins).toEqual(DEFAULT_CORS_ORIGINS);
        }
      });
    });
  });

  it('PORT: 정수 1~65535만', () => {
    for (const bad of ['0', '65536', '3000.5', '-1', 'abc', '0x10', '1e3']) {
      const error = expectConfigError(() => loadAppConfig({ PORT: bad }));
      expect(error.issues).toHaveLength(1);
      expect(error.issues[0]!.variable).toBe('PORT');
      expect(error.message).not.toContain(bad === '0' ? '=0' : bad);
    }
    expect(loadAppConfig({ PORT: '65535' }).port).toBe(65_535);
    expect(loadAppConfig({ PORT: '00080' }).port).toBe(80);
    expect(loadAppConfig({ PORT: '1' }).port).toBe(1);
  });

  it('PORT: 아주 큰 값도 한국어 문구 issue 1개 (QA Y1)', () => {
    for (const bad of ['123456', '123456789012345678901', '9'.repeat(400)]) {
      const error = expectConfigError(() => loadAppConfig({ PORT: bad }));
      expect(error.issues).toEqual([{ variable: 'PORT', message: '1~65535 사이의 정수여야 해요' }]);
    }
  });

  it('LOG_FORMAT: text·json만 (대소문자 구분)', () => {
    expect(expectConfigError(() => loadAppConfig({ LOG_FORMAT: 'JSON' })).issues[0]!.variable).toBe('LOG_FORMAT');
    expect(expectConfigError(() => loadAppConfig({ LOG_FORMAT: 'pretty' })).message).not.toContain('pretty');
  });

  it('NODE_ENV: development·test·production만', () => {
    expect(loadAppConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example' }).nodeEnv).toBe('production');
    const error = expectConfigError(() => loadAppConfig({ NODE_ENV: 'staging-secret' }));
    expect(error.issues[0]!.variable).toBe('NODE_ENV');
    expect(inspect(error, { showHidden: true, depth: 10 })).not.toContain('staging-secret');
  });

  it('여러 문제를 한 번에 모아 알린다', () => {
    const error = expectConfigError(() => loadAppConfig({ PORT: 'x', LOG_FORMAT: 'y', NODE_ENV: 'z', CORS_ORIGINS: 'w' }));
    expect(error.issues.map((issue) => issue.variable).sort()).toEqual(['CORS_ORIGINS', 'LOG_FORMAT', 'NODE_ENV', 'PORT']);
    expect(error.message).toContain('apps/api/.env.example');
  });

  it('인자가 없으면 process.env를 읽는다', () => {
    vi.stubEnv('PORT', '4321');
    vi.stubEnv('JWT_ACCESS_SECRET', TEST_SECRET);
    try {
      expect(loadAppConfigRaw().port).toBe(4321);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('loadAppConfig — 인증 (01-auth 8장)', () => {
  describe('JWT_ACCESS_SECRET', () => {
    it.each([undefined, '', '   '])('없으면(%j) 기동 실패 — 기본값 없음', (secret) => {
      const error = expectConfigError(() => loadAppConfigRaw({ JWT_ACCESS_SECRET: secret }));
      expect(error.issues).toEqual([{ variable: 'JWT_ACCESS_SECRET', message: expect.stringContaining('32바이트') }]);
    });

    it('UTF-8 32바이트 이상만 — 31바이트는 실패, 값은 오류에 없음', () => {
      const short = 'LEAKME-'.padEnd(31, 'x');
      const error = expectConfigError(() => loadAppConfigRaw({ JWT_ACCESS_SECRET: short }));
      expect(error.issues.map((issue) => issue.variable)).toEqual(['JWT_ACCESS_SECRET']);
      expect(inspect(error, { showHidden: true, depth: 10 })).not.toContain('LEAKME');
      expect(loadAppConfigRaw({ JWT_ACCESS_SECRET: 'x'.repeat(32) }).auth.jwtAccessSecret).toBe('x'.repeat(32));
    });

    it('글자 수가 아니라 바이트 수로 센다 (한글 11자 = 33바이트 통과)', () => {
      expect(loadAppConfigRaw({ JWT_ACCESS_SECRET: '가'.repeat(11) }).auth.jwtAccessSecret).toBe('가'.repeat(11));
      expect(() => loadAppConfigRaw({ JWT_ACCESS_SECRET: '가'.repeat(10) + 'x' })).toThrow(AppConfigError);
    });

    it('다른 변수 오류와 함께 모아 알린다', () => {
      const error = expectConfigError(() => loadAppConfigRaw({ PORT: 'x' }));
      expect(error.issues.map((issue) => issue.variable).sort()).toEqual(['JWT_ACCESS_SECRET', 'PORT']);
    });
  });

  it.each([
    ['ACCESS_TOKEN_TTL_SECONDS', '60', '3600', ['59', '3601']],
    ['REFRESH_TOKEN_TTL_WEB_SECONDS', '3600', '7776000', ['3599', '7776001']],
    ['REFRESH_TOKEN_TTL_APP_SECONDS', '3600', '7776000', ['3599', '7776001']],
  ] as const)('%s: %s~%s 정수 초만', (variable, min, max, outOfRange) => {
    const read = (value: string) => {
      const auth = loadAppConfig({ [variable]: value }).auth;
      if (variable === 'ACCESS_TOKEN_TTL_SECONDS') return auth.accessTokenTtlSeconds;
      return auth.refreshTokenTtlSeconds[variable === 'REFRESH_TOKEN_TTL_WEB_SECONDS' ? 'WEB' : 'MOBILE'];
    };
    expect(read(min)).toBe(Number(min));
    expect(read(` ${max} `)).toBe(Number(max));
    for (const bad of [...outOfRange, '900.5', '-900', '15m', '1e3', '9'.repeat(400)]) {
      const error = expectConfigError(() => loadAppConfig({ [variable]: bad }));
      expect(error.issues).toEqual([{ variable, message: `${min}~${max} 사이의 정수(초)여야 해요` }]);
    }
  });

  it('제품별 refresh 수명은 따로 (WEB ↔ _WEB_, MOBILE ↔ _APP_)', () => {
    expect(
      loadAppConfig({ REFRESH_TOKEN_TTL_WEB_SECONDS: '7200', REFRESH_TOKEN_TTL_APP_SECONDS: '86400' }).auth.refreshTokenTtlSeconds,
    ).toEqual({ WEB: 7_200, MOBILE: 86_400 });
  });

  describe('AUTH_COOKIE_SECURE', () => {
    it('소문자 true·false만, 기본 true', () => {
      expect(loadAppConfig({}).auth.cookieSecure).toBe(true);
      expect(loadAppConfig({ AUTH_COOKIE_SECURE: 'false' }).auth.cookieSecure).toBe(false);
      expect(loadAppConfig({ AUTH_COOKIE_SECURE: ' true ' }).auth.cookieSecure).toBe(true);
      for (const bad of ['TRUE', 'False', '0', '1', 'yes']) {
        expect(expectConfigError(() => loadAppConfig({ AUTH_COOKIE_SECURE: bad })).issues).toEqual([
          { variable: 'AUTH_COOKIE_SECURE', message: 'true 또는 false여야 해요' },
        ]);
      }
    });

    it('production에서 false면 기동 실패 (다른 오류와 함께)', () => {
      const error = expectConfigError(() => loadAppConfig({ NODE_ENV: 'production', AUTH_COOKIE_SECURE: ' false ' }));
      expect(error.issues.map((issue) => issue.variable).sort()).toEqual(['AUTH_COOKIE_SECURE', 'CORS_ORIGINS']);
      const ok = loadAppConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example', AUTH_COOKIE_SECURE: 'true' });
      expect(ok.auth.cookieSecure).toBe(true);
    });

    it('development·test에서는 false 허용 (LAN http·Safari localhost 개발용)', () => {
      expect(loadAppConfig({ NODE_ENV: 'test', AUTH_COOKIE_SECURE: 'false' }).auth.cookieSecure).toBe(false);
    });
  });

  describe('TRUST_PROXY', () => {
    it('false·loopback·홉 수·IP·CIDR 목록', () => {
      expect(loadAppConfig({}).trustProxy).toBe(false);
      expect(loadAppConfig({ TRUST_PROXY: 'false' }).trustProxy).toBe(false);
      expect(loadAppConfig({ TRUST_PROXY: ' loopback ' }).trustProxy).toBe('loopback');
      expect(loadAppConfig({ TRUST_PROXY: '1' }).trustProxy).toBe(1);
      expect(loadAppConfig({ TRUST_PROXY: '5' }).trustProxy).toBe(5);
      expect(loadAppConfig({ TRUST_PROXY: '10.0.0.1, 172.16.0.0/12,::1,fd00::/16' }).trustProxy).toEqual([
        '10.0.0.1',
        '172.16.0.0/12',
        '::1',
        'fd00::/16',
      ]);
    });

    it('true·0·6 이상·모두 신뢰(/0)·이름·틀린 주소는 기동 실패, 값은 오류에 없음', () => {
      for (const bad of ['true', 'TRUE', '0', '6', '01', '1.5', 'Loopback', 'loopback,10.0.0.1', '0.0.0.0/0', '::/0', '0.0.0.0/1,128.0.0.0/1', '::/1,8000::/1', '10.0.0.0/33', '10.0.0.0/08', '10.0.0.0/255.0.0.0', '10.0.0.1,', 'fe80::1%eth0', 'SECRET.example', '10.0.0.256']) {
        const error = expectConfigError(() => loadAppConfig({ TRUST_PROXY: bad }));
        expect(error.issues.map((issue) => issue.variable), bad).toEqual(['TRUST_PROXY']);
        expect(inspect(error, { showHidden: true, depth: 10 })).not.toContain('SECRET');
      }
    });
  });
});

describe('isTrustedProxyAddress · parseTrustProxy', () => {
  it('주소·접두사 길이 경계 (IPv4 /8~/32, IPv6 /16~/128 — S-1)', () => {
    expect(isTrustedProxyAddress('10.0.0.0/8')).toBe(true);
    expect(isTrustedProxyAddress('10.0.0.0/7')).toBe(false);
    expect(isTrustedProxyAddress('10.0.0.0/1')).toBe(false);
    expect(isTrustedProxyAddress('10.0.0.0/32')).toBe(true);
    expect(isTrustedProxyAddress('fd00::/16')).toBe(true);
    expect(isTrustedProxyAddress('fd00::/15')).toBe(false);
    expect(isTrustedProxyAddress('::/1')).toBe(false);
    expect(isTrustedProxyAddress('::1/128')).toBe(true);
    expect(isTrustedProxyAddress('::1/129')).toBe(false);
    expect(isTrustedProxyAddress('::ffff:10.0.0.1')).toBe(true);
    expect(isTrustedProxyAddress('')).toBe(false);
  });

  it('빈 항목은 틀린 값 (쉼표 실수를 조용히 넘기지 않음)', () => {
    expect(parseTrustProxy('10.0.0.1,,10.0.0.2')).toBeNull();
  });
});

describe('normalizeOrigin', () => {
  it('브라우저 Origin 직렬화 형태로', () => {
    expect(normalizeOrigin('HTTP://Example.COM:80')).toBe('http://example.com');
    expect(normalizeOrigin('https://example.com:8443')).toBe('https://example.com:8443');
    expect(normalizeOrigin('http://[::1]:5173')).toBe('http://[::1]:5173');
  });

  it('형식 오류 → null', () => {
    for (const bad of ['localhost:5173', 'http://', 'http://a.example/', 'http://a.example?x', 'http://a.example#x', 'null', 'http://a b']) {
      expect(normalizeOrigin(bad)).toBeNull();
    }
  });

  it("'@'가 있으면 빈 계정 정보여도 거부, 포트 0 거부 (agy #3)", () => {
    for (const bad of ['http://@localhost:5173', 'http://:@localhost:5173', 'http://u@localhost', 'http://localhost:0', 'http://localhost:00']) {
      expect(normalizeOrigin(bad)).toBeNull();
    }
    expect(normalizeOrigin('http://localhost:65535')).toBe('http://localhost:65535');
    expect(normalizeOrigin('http://localhost:65536')).toBeNull();
  });
});

describe('normalizeOriginList', () => {
  it('정규화·중복 제거, 빈 항목은 건너뛰되 위치는 원래 번호', () => {
    expect(normalizeOriginList(['HTTP://A.example:80', '', ' http://a.example ', 'bad', 'https://b.example'])).toEqual({
      origins: ['http://a.example', 'https://b.example'],
      invalidPositions: [4],
    });
  });
});
