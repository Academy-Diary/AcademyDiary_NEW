/**
 * 0-5 B4 보안 기반 e2e — 보안 헤더·CSRF(Fetch Metadata)·CORS·요청 제한(429).
 * 운영과 같은 `configureApp()`(test/support/test-app.ts). CORS 허용 = CSRF 신뢰 출처 = `TEST_CORS_ORIGIN`.
 * supertest는 브라우저가 아니라 `Sec-Fetch-Site`·`Origin`을 직접 넣어 브라우저 요청을 흉내 낸다.
 */
import type { INestApplication } from '@nestjs/common';
import { ApiErrorBodySchema } from '@academy/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { NEST_CSRF_DENIED_MESSAGES } from '../src/common/errors/all-exceptions.filter.js';
import { captureOutput, createTestApp, TEST_CORS_ORIGIN } from './support/test-app.js';

/** `app.useSecurityHeaders()` 기본값(helmet 8과 같음, 00-common 7.9) */
const EXPECTED_SECURITY_HEADERS: Record<string, string | RegExp> = {
  'content-security-policy': /^default-src 'self';/,
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'origin-agent-cluster': '?1',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-dns-prefetch-control': 'off',
  'x-download-options': 'noopen',
  'x-frame-options': 'SAMEORIGIN',
  'x-permitted-cross-domain-policies': 'none',
  'x-xss-protection': '0',
};

const UNTRUSTED_ORIGIN = 'http://evil.example';

function jsonLines(text: string): Record<string, any>[] {
  return text
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, any>];
      } catch {
        return [];
      }
    });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('보안 기반 (B4)', () => {
  let app: INestApplication<App>;
  let output: ReturnType<typeof captureOutput>;

  beforeAll(async () => {
    app = await createTestApp({ logFormat: 'json' });
  });

  beforeEach(() => {
    output = captureOutput();
  });

  afterEach(() => {
    output.restore();
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer());

  function expectErrorBody(res: request.Response, status: number, code: string) {
    expect(res.status).toBe(status);
    const body = ApiErrorBodySchema.parse(res.body);
    expect(body.code).toBe(code);
    expect(body.requestId).toBe(res.headers['x-request-id']);
    return body;
  }

  function expectSecurityHeaders(res: request.Response) {
    for (const [name, expected] of Object.entries(EXPECTED_SECURITY_HEADERS)) {
      if (typeof expected === 'string') {
        expect(res.headers[name], name).toBe(expected);
      } else {
        expect(res.headers[name], name).toMatch(expected);
      }
    }
    expect(res.headers['x-powered-by']).toBeUndefined();
  }

  describe('보안 헤더 (00-common 7.9)', () => {
    it('성공·404(접두사 안/밖)·JSON 전용 400·깨진 JSON 400·사전 요청 모두 보안 헤더 + X-Powered-By 없음', async () => {
      const responses = [
        await http().get('/health').expect(200),
        await http().get('/api/v1/nope').expect(404),
        await http().get('/nope').expect(404),
        await http().post('/api/v1/__test/echo').set('Content-Type', 'text/plain').send('x').expect(400),
        await http().post('/api/v1/__test/echo').set('Content-Type', 'application/json').send('{bad').expect(400),
        await http()
          .options('/api/v1/__test/echo')
          .set('Origin', TEST_CORS_ORIGIN)
          .set('Access-Control-Request-Method', 'POST')
          .expect(204),
      ];
      for (const res of responses) {
        expectSecurityHeaders(res);
      }
    });
  });

  describe('CSRF (00-common 7.7, Nest enableCsrfProtection)', () => {
    const postEcho = () => http().post('/api/v1/__test/echo').set('Content-Type', 'application/json');
    const validBody = JSON.stringify({ name: '다온', age: 1 });

    it('신뢰 출처의 같은 사이트 요청(Sec-Fetch-Site: same-site, 개발 5173 → 3000) → 통과', async () => {
      await postEcho().set('Sec-Fetch-Site', 'same-site').set('Origin', TEST_CORS_ORIGIN).send(validBody).expect(201);
    });

    it('Vite 프록시 경유(같은 출처): same-origin 또는 Origin = Host → 통과', async () => {
      await postEcho().set('Sec-Fetch-Site', 'same-origin').set('Origin', 'http://192.168.0.10:5174').send(validBody).expect(201);
      await postEcho()
        .set('Host', '192.168.0.10:5174')
        .set('Origin', 'http://192.168.0.10:5174')
        .send(validBody)
        .expect(201);
    });

    it('브라우저 헤더가 없는 요청(curl·서버 간) → 통과, 안전한 메서드는 교차 출처여도 통과', async () => {
      await postEcho().send(validBody).expect(201);
      await http().get('/health').set('Sec-Fetch-Site', 'cross-site').set('Origin', UNTRUSTED_ORIGIN).expect(200);
    });

    it.each([
      ['cross-site', UNTRUSTED_ORIGIN],
      ['same-site', 'http://localhost:9999'], // 같은 사이트라도 신뢰 목록에 없으면 거부
    ])('Sec-Fetch-Site: %s + 비신뢰 출처 → 403 CSRF_REJECTED', async (site, origin) => {
      const res = await postEcho().set('Sec-Fetch-Site', site).set('Origin', origin).send(validBody);
      const body = expectErrorBody(res, 403, 'CSRF_REJECTED');
      expect(body.message).toBe('요청을 처리하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
      expectSecurityHeaders(res);
      // 비신뢰 출처라 CORS 허용 헤더가 없다(신뢰 목록 = CORS 목록)
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('Sec-Fetch-Site 없음 + Origin이 Host와 다르고 비신뢰 → 403 CSRF_REJECTED (Nest 두 번째 거부 문구)', async () => {
      const res = await postEcho().set('Origin', UNTRUSTED_ORIGIN).send(validBody);
      expectErrorBody(res, 403, 'CSRF_REJECTED');
    });

    it('CSRF 검사가 JSON 전용 검사·본문 파싱보다 앞: 폼 위조·깨진 JSON도 403, 4xx라 error 로그 없음, 접근 로그 403', async () => {
      const form = await http()
        .post('/api/v1/__test/echo')
        .set('Sec-Fetch-Site', 'cross-site')
        .set('Origin', UNTRUSTED_ORIGIN)
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .send('name=a');
      expectErrorBody(form, 403, 'CSRF_REJECTED');
      const broken = await postEcho().set('Sec-Fetch-Site', 'cross-site').set('Origin', UNTRUSTED_ORIGIN).send('{bad');
      expectErrorBody(broken, 403, 'CSRF_REJECTED');
      await settle();
      const lines = jsonLines(output.text());
      expect(lines.filter((l) => l.level === 'error')).toHaveLength(0);
      const access = lines.filter((l) => l.context === 'Access' && l.params?.requestId === form.headers['x-request-id']);
      expect(access).toHaveLength(1);
      expect(access[0]!.params).toMatchObject({ status: 403, route: '(unmatched)' });
    });

    it('필터가 판별하는 Nest 거부 문구 목록은 2종 (0-5 계획 Q4 — 문구 자체의 일치는 위 두 거부 케이스가 고정)', () => {
      // 문구가 추가·삭제되면 위 거부 케이스와 짝이 맞는지 다시 확인하라는 표지. 각 문구가 실제 거부 응답과 일치하는지는
      // 위 'Sec-Fetch-Site: … + 비신뢰 출처'(첫 번째 문구)·'Sec-Fetch-Site 없음 + Origin이 Host와 다르고 비신뢰'(두 번째 문구)
      // 케이스가 403 CSRF_REJECTED로 검사한다
      expect(NEST_CSRF_DENIED_MESSAGES).toHaveLength(2);
    });
  });

  describe('CORS (00-common 7.8)', () => {
    it('허용 출처: credentials·노출 헤더(X-Request-Id, Retry-After), 비허용 출처: 허용 헤더 없음', async () => {
      const allowed = await http().get('/health').set('Origin', TEST_CORS_ORIGIN).expect(200);
      expect(allowed.headers['access-control-allow-origin']).toBe(TEST_CORS_ORIGIN);
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');
      expect(allowed.headers['access-control-expose-headers']).toBe('X-Request-Id,Retry-After');
      expect(allowed.headers.vary).toMatch(/Origin/);

      const denied = await http().get('/health').set('Origin', UNTRUSTED_ORIGIN).expect(200);
      // 비허용 출처에는 Access-Control-Allow-Origin이 없다 → 브라우저가 응답을 읽지 못함.
      // (cors 패키지는 Allow-Credentials·Expose-Headers를 출처와 무관하게 붙이지만, Allow-Origin 없이는 효과가 없다)
      expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('사전 요청: 허용 헤더 Authorization, Content-Type, Idempotency-Key + 요청 ID', async () => {
      const preflight = await http()
        .options('/api/v1/__test/echo')
        .set('Origin', TEST_CORS_ORIGIN)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'authorization,content-type')
        .expect(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(TEST_CORS_ORIGIN);
      expect(preflight.headers['access-control-allow-headers']).toBe('Authorization,Content-Type,Idempotency-Key');
      expect(preflight.headers['x-request-id']).toBeDefined();
    });
  });

  describe('요청 제한 (00-common 14장)', () => {
    it('한도(2회) 초과 → 429 RATE_LIMITED + Retry-After(정수 초), throttler 기본 헤더 없음, CORS로 Retry-After 노출', async () => {
      const send = () => http().get('/api/v1/__test/throttled').set('Origin', TEST_CORS_ORIGIN);
      for (let i = 0; i < 2; i += 1) {
        const ok = await send().expect(200);
        expect(Object.keys(ok.headers).filter((h) => h.startsWith('x-ratelimit'))).toEqual([]);
      }
      const limited = await send();
      const body = expectErrorBody(limited, 429, 'RATE_LIMITED');
      expect(body.message).toBe('요청이 많아 잠시 막혔어요. 잠시 후 다시 시도해 주세요.');
      expect(limited.headers['retry-after']).toMatch(/^[1-9][0-9]*$/);
      expect(Number(limited.headers['retry-after'])).toBeLessThanOrEqual(60);
      expect(Object.keys(limited.headers).filter((h) => h.startsWith('x-ratelimit') || h.startsWith('retry-after-'))).toEqual([]);
      expect(limited.headers['access-control-expose-headers']).toContain('Retry-After');
      await settle();
      expect(jsonLines(output.text()).filter((l) => l.level === 'error')).toHaveLength(0);
    });

    it('제한을 붙이지 않은 경로는 제한 없음 (전역 가드 없음)', async () => {
      for (let i = 0; i < 5; i += 1) {
        await http().get('/health').expect(200);
      }
    });

    it('가드만 붙이고 @Throttle 수치가 없으면 500 (조용히 제한 없음이 되지 않음)', async () => {
      const res = await http().get('/api/v1/__test/throttled-unconfigured');
      expectErrorBody(res, 500, 'INTERNAL_ERROR');
    });
  });
});
