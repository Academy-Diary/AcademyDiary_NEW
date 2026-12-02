/**
 * 0-5 B3 HTTP 기반 e2e — 접두사·요청 ID·접근 로그·전역 예외 필터(Q-1)·검증 파이프·직렬화·no-store·JSON 전용 검사.
 * 운영과 같은 `configureApp()` + 테스트 전용 컨트롤러(test/support/test-app.ts). 실제 테스트 DB(academy_test) 사용.
 * 로그 검사는 stdout·stderr 전체를 가로채 문자열로 확인한다(사람 눈 확인에 의존하지 않음, 0-5 계획 6.4).
 */
import { randomBytes } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { ApiErrorBodySchema } from '@academy/shared';
import { sql } from 'drizzle-orm';
import { getDrizzleToken } from '@nestjs/drizzle';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import type { Database } from '../src/db/database.js';
import { deadlockProbeTableName } from './setup/test-database-url.js';
import { captureOutput, createTestApp, duplicateProbe, TEST_CORS_ORIGIN } from './support/test-app.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** JSON 로그 줄 파싱 (JSON이 아닌 줄은 건너뜀) */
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

/** 응답이 앞으로 로그를 다 쓸 때까지 (접근 로그는 'close' 이벤트에서 쓴다) */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('HTTP 공통 기반 (B3)', () => {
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
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const body = ApiErrorBodySchema.parse(res.body); // 형식 전체 검사 (00-common 5.1)
    expect(body.code).toBe(code);
    expect(body.status).toBe(status);
    expect(body.requestId).toBe(res.headers['x-request-id']);
    return body;
  }

  describe('접두사 /api/v1', () => {
    it('/health는 접두사 밖 200, no-store 없음', async () => {
      const res = await http().get('/health').expect(200);
      expect(res.body.status).toBe('ok');
      expect(res.headers['x-request-id']).toMatch(UUID_V4);
      expect(res.headers['cache-control']).toBeUndefined();
    });

    it('/api/v1/health·없는 경로 → 404 NOT_FOUND 평면 형식 + no-store', async () => {
      for (const path of ['/api/v1/health', '/api/v1/nope', '/nope']) {
        const res = await http().get(path);
        expectErrorBody(res, 404, 'NOT_FOUND');
        expect(res.body.message).toBe('찾을 수 없는 항목이에요.');
      }
      const api = await http().get('/api/v1/nope');
      expect(api.headers['cache-control']).toBe('no-store');
    });

    it('성공 응답에도 /api는 Cache-Control: no-store — 대문자 경로도 (QA B3-3)', async () => {
      const res = await http().get('/api/v1/__test/items/3').expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const upper = await http().get('/API/V1/__TEST/items/3').expect(200);
      expect(upper.headers['cache-control']).toBe('no-store');
      const upperMissing = await http().get('/API/v1/nope').expect(404);
      expect(upperMissing.headers['cache-control']).toBe('no-store');
    });
  });

  describe('요청 ID', () => {
    it('서버가 만든 UUID v4, 요청마다 다름, 클라이언트 X-Request-Id는 무시', async () => {
      const a = await http().get('/health').set('X-Request-Id', 'client-supplied');
      const b = await http().get('/health');
      expect(a.headers['x-request-id']).toMatch(UUID_V4);
      expect(a.headers['x-request-id']).not.toBe('client-supplied');
      expect(a.headers['x-request-id']).not.toBe(b.headers['x-request-id']);
    });

    it('본문 파싱 뒤 핸들러에서도 요청 컨텍스트(ALS)가 유지된다', async () => {
      const res = await http().post('/api/v1/__test/echo').send({ name: '다온', age: 10 }).expect(201);
      expect(res.body.contextRequestId).toBe(res.headers['x-request-id']);
    });
  });

  describe('검증 파이프 → 400 VALIDATION_FAILED + fieldErrors (00-common 5.4)', () => {
    const echo = (body: unknown) => http().post('/api/v1/__test/echo').send(body as object);
    const fields = (res: request.Response) =>
      Object.fromEntries((res.body.fieldErrors as { field: string; code: string }[]).map((e) => [e.field, e.code]));

    it('누락·null·빈 문자열(필수) → REQUIRED, 스키마 문구 그대로', async () => {
      const missing = await echo({});
      expectErrorBody(missing, 400, 'VALIDATION_FAILED');
      expect(fields(missing)).toEqual({ name: 'REQUIRED', age: 'REQUIRED' });
      expect(missing.body.fieldErrors[0].message).toBe('이름을 입력해 주세요');
      expect(missing.body.message).toBe('입력 내용을 확인해 주세요.');

      const blank = await echo({ name: '', age: null });
      expect(fields(blank)).toEqual({ name: 'REQUIRED', age: 'REQUIRED' });
    });

    it('형식·타입·길이·범위·중첩 경로 + 같은 칸은 1개만, 응답에 입력값 없음', async () => {
      const res = await echo({
        name: '다온',
        age: 'secret-age-value',
        nickname: 'x',
        tags: ['a', 'b', 'c'],
        children: [{}, { name: 7 }],
        code: 'ab', // min(3)·regex 둘 다 실패 → 1개
      });
      expectErrorBody(res, 400, 'VALIDATION_FAILED');
      expect(fields(res)).toEqual({
        age: 'INVALID_TYPE',
        nickname: 'TOO_SHORT',
        tags: 'TOO_LONG',
        'children.0.name': 'REQUIRED',
        'children.1.name': 'INVALID_TYPE',
        code: 'TOO_SHORT',
      });
      expect(res.body.fieldErrors.filter((e: { field: string }) => e.field === 'code')).toHaveLength(1);
      expect(JSON.stringify(res.body)).not.toContain('secret-age-value');
      expect(await echo({ name: '다온', age: 0 }).then(fields)).toEqual({ age: 'OUT_OF_RANGE' });
    });

    it('스키마가 문구를 지정하지 않은 칸은 Zod 한국어 기본 문구 (z.locales.ko, 입력값 없음)', async () => {
      const res = await echo({ name: '다온', age: 3, tags: [98765] }); // tags 원소 z.string()은 문구 미지정
      const [error] = res.body.fieldErrors as { field: string; message: string }[];
      expect(error!.field).toBe('tags.0');
      expect(error!.message).toMatch(/[가-힣]/);
      expect(error!.message).not.toContain('98765');
    });

    it('선택 칸의 빈 문자열 → INVALID_FORMAT (REQUIRED 아님)', async () => {
      expect(await echo({ name: '다온', age: 3, nickname: '' }).then(fields)).toEqual({ nickname: 'INVALID_FORMAT' });
    });

    it('모르는 필드는 버리고(strip) trim 등 변환된 값을 핸들러에 넘긴다', async () => {
      const res = await echo({ name: '  다온 ', age: 3, isAdmin: true }).expect(201);
      expect(res.body.body).toEqual({ name: '다온', age: 3 });
    });

    it('경로 변수·쿼리도 같은 형식 (R1-1: "0"은 OUT_OF_RANGE)', async () => {
      const zero = await http().get('/api/v1/__test/items/0');
      expectErrorBody(zero, 400, 'VALIDATION_FAILED');
      expect(fields(zero)).toEqual({ itemId: 'OUT_OF_RANGE' });
      expect(await http().get('/api/v1/__test/items/abc').then(fields)).toEqual({ itemId: 'INVALID_FORMAT' });
      expect(await http().get('/api/v1/__test/items/1?cursor=').then(fields)).toEqual({ cursor: 'INVALID_FORMAT' });
      expect(await http().get('/api/v1/__test/items/1?size=').then(fields)).toEqual({ size: 'INVALID_FORMAT' });
      expect(await http().get('/api/v1/__test/items/1?size=0').then(fields)).toEqual({ size: 'OUT_OF_RANGE' });
      const ok = await http().get('/api/v1/__test/items/12?size=5').expect(200);
      expect(ok.body).toEqual({ itemId: 12, query: { size: 5 } });
    });
  });

  describe('응답 직렬화', () => {
    it('응답 스키마에 없는 필드(passwordHash)는 나가지 않는다', async () => {
      const res = await http().get('/api/v1/__test/serialize').expect(200);
      expect(res.body).toEqual({ id: 1, name: '김다온' });
    });

    it('스키마 불일치 → 500 INTERNAL_ERROR, 로그는 error 1줄', async () => {
      const res = await http().get('/api/v1/__test/serialize-bad');
      const body = expectErrorBody(res, 500, 'INTERNAL_ERROR');
      expect(body.message).toBe('일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
      await settle();
      const errors = jsonLines(output.text()).filter((l) => l.level === 'error');
      expect(errors).toHaveLength(1);
      expect(errors[0]!.params.requestId).toBe(body.requestId);
      expect(errors[0]!.params.error.message).toMatch(/^Serialization failed: /);
    });
  });

  describe('본문 형식 (00-common 3장·7.7-3, 계획 Q7)', () => {
    it('깨진 JSON → 400 BAD_REQUEST (파서 메시지·본문 조각 없음)', async () => {
      const res = await http()
        .post('/api/v1/__test/echo')
        .set('Content-Type', 'application/json')
        .send('{"name": "secret-fragment');
      expectErrorBody(res, 400, 'BAD_REQUEST');
      expect(JSON.stringify(res.body)).not.toContain('secret-fragment');
    });

    it('100kb 초과 → 413 PAYLOAD_TOO_LARGE', async () => {
      const res = await http()
        .post('/api/v1/__test/echo')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ name: 'x'.repeat(110 * 1024), age: 1 }));
      expectErrorBody(res, 413, 'PAYLOAD_TOO_LARGE');
    });

    it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])(
      'JSON이 아닌 Content-Type(%s) 본문 → 400 BAD_REQUEST',
      async (type) => {
        const res = await http().post('/api/v1/__test/echo').set('Content-Type', type).send('name=a');
        expectErrorBody(res, 400, 'BAD_REQUEST');
      },
    );

    it('JSON 전용 검사의 400에도 CORS 헤더가 붙는다 — CORS가 그 앞 (agy 2·QA B3-8)', async () => {
      const res = await http()
        .post('/api/v1/__test/echo')
        .set('Origin', TEST_CORS_ORIGIN)
        .set('Content-Type', 'text/plain')
        .send('x');
      expectErrorBody(res, 400, 'BAD_REQUEST');
      expect(res.headers['access-control-allow-origin']).toBe(TEST_CORS_ORIGIN);
      // 사전 요청(OPTIONS)에도 요청 ID — 요청 컨텍스트가 CORS 앞
      const preflight = await http()
        .options('/api/v1/__test/echo')
        .set('Origin', TEST_CORS_ORIGIN)
        .set('Access-Control-Request-Method', 'POST');
      expect(preflight.headers['x-request-id']).toBeDefined();
    });

    it('Content-Length: 00(0바이트) POST는 본문 없음으로 허용 (agy 4)', async () => {
      await http().post('/api/v1/__test/no-body').set('Content-Length', '00').expect(201);
    });

    it('Content-Type 없는 본문 → 400, 본문 없는 POST는 허용, charset 붙은 JSON은 허용', async () => {
      const noType = await http().post('/api/v1/__test/echo').set('Content-Length', '3').send(Buffer.from('abc'));
      expectErrorBody(noType, 400, 'BAD_REQUEST');
      await http().post('/api/v1/__test/no-body').expect(201);
      await http()
        .post('/api/v1/__test/echo')
        .set('Content-Type', 'application/json; charset=utf-8')
        .send(JSON.stringify({ name: '다온', age: 1 }))
        .expect(201);
    });
  });

  describe('예외 → 상태 매핑', () => {
    it.each([
      ['queue', 503, 'SERVICE_UNAVAILABLE', 'QUEUE_LIMIT'],
      ['pool-closed', 503, 'SERVICE_UNAVAILABLE', 'POOL_CLOSED'],
    ])('mysql2 풀 오류(%s) → %d %s (QA B2-4)', async (kind, status, code, poolError) => {
      const res = await http().get(`/api/v1/__test/throw/${kind}`);
      expectErrorBody(res, status, code);
      await settle();
      const [line] = jsonLines(output.text()).filter((l) => l.level === 'error');
      expect(line!.params.error).toEqual({ name: 'Error', poolError });
    });

    it('max_statement_time 초과(1969) → 503 SERVICE_UNAVAILABLE, 로그는 errno·sqlState만', async () => {
      const res = await http().get('/api/v1/__test/statement-timeout');
      expectErrorBody(res, 503, 'SERVICE_UNAVAILABLE');
      await settle();
      const [line] = jsonLines(output.text()).filter((l) => l.level === 'error');
      expect(line!.params.error.db).toMatchObject({ errno: 1969, sqlState: '70100' });
      expect(output.text()).not.toContain('SLEEP');
    });

    it('CSRF 거부 문구 → 403 CSRF_REJECTED, 다른 403 → FORBIDDEN (4xx는 error 로그 없음)', async () => {
      expectErrorBody(await http().get('/api/v1/__test/throw/csrf'), 403, 'CSRF_REJECTED');
      expectErrorBody(await http().get('/api/v1/__test/throw/forbidden'), 403, 'FORBIDDEN');
      await settle();
      expect(jsonLines(output.text()).filter((l) => l.level === 'error')).toHaveLength(0);
    });

    it('그 밖 오류 → 500, 응답·로그에 오류 메시지 원문 없음 (스택 프레임만)', async () => {
      const res = await http().get('/api/v1/__test/throw/other');
      expectErrorBody(res, 500, 'INTERNAL_ERROR');
      await settle();
      const text = output.text();
      expect(text).not.toContain('secret-in-message');
      expect(text).not.toContain('010-1234-5678');
      const [line] = jsonLines(text).filter((l) => l.level === 'error');
      expect(line!.params.error.name).toBe('Error');
      expect(line!.params.error.stack).toMatch(/^\s+at /);
    });
  });

  describe('1062 회귀 (QA Q-1): 처리하지 않은 중복 오류', () => {
    const table = deadlockProbeTableName(process.pid, Date.now() + 2); // probe 규칙 → 남으면 globalSetup이 정리
    let db: Database;

    beforeAll(async () => {
      db = app.get<Database>(getDrizzleToken());
      duplicateProbe.table = table;
      await db.execute(
        sql`CREATE TABLE ${sql.identifier(table)} (id INT AUTO_INCREMENT PRIMARY KEY, email VARCHAR(100) NOT NULL, CONSTRAINT uq_probe_email UNIQUE (email))`,
      );
    });

    afterAll(async () => {
      await db.execute(sql`DROP TABLE IF EXISTS ${sql.identifier(table)}`);
    });

    it('500 INTERNAL_ERROR, 응답·로그 전체에 값·SQL·Duplicate entry가 없다', async () => {
      const email = `dup-${randomBytes(6).toString('hex')}@example.com`;
      const res = await http().post('/api/v1/__test/duplicate').send({ email });
      const body = expectErrorBody(res, 500, 'INTERNAL_ERROR');
      await settle();
      const logged = output.text();
      for (const text of [JSON.stringify(res.body), logged]) {
        expect(text).not.toContain(email);
        expect(text).not.toContain(email.split('@')[0]!);
        expect(text).not.toContain('Duplicate entry');
        expect(text).not.toMatch(/insert into/i);
        expect(text).not.toContain('params:'); // DrizzleQueryError 메시지의 파라미터 줄
        expect(text).not.toContain('Failed query');
        expect(text).not.toContain(table);
      }
      const errors = jsonLines(logged).filter((l) => l.level === 'error');
      expect(errors).toHaveLength(1);
      expect(errors[0]!.params).toMatchObject({
        requestId: body.requestId,
        status: 500,
        code: 'INTERNAL_ERROR',
        error: { name: 'DrizzleQueryError', db: { errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' } },
      });
      expect(errors[0]!.params.error.stack).toBeUndefined();
    });
  });

  describe('접근 로그 (00-common 15.2)', () => {
    it('요청당 1줄, 라우트 패턴만(실제 ID·쿼리 문자열 없음), JSON', async () => {
      const res = await http().get('/api/v1/__test/items/98765?cursor=searchSecret&size=7').expect(200);
      await settle();
      const text = output.text();
      const access = jsonLines(text).filter((l) => l.context === 'Access');
      expect(access).toHaveLength(1);
      expect(access[0]!.params).toEqual({
        requestId: res.headers['x-request-id'],
        method: 'GET',
        route: '/api/v1/__test/items/:itemId',
        status: 200,
        durationMs: expect.any(Number),
        userId: null,
        academyId: null,
        aborted: false,
      });
      expect(text).not.toContain('searchSecret');
      expect(text).not.toContain('98765');
    });

    it('매칭되는 라우트가 없으면 (unmatched) — 요청 경로 원문을 쓰지 않음', async () => {
      await http().get('/api/v1/members/secret-path-segment').expect(404);
      await settle();
      const [line] = jsonLines(output.text()).filter((l) => l.context === 'Access');
      expect(line!.params.route).toBe('(unmatched)');
      expect(output.text()).not.toContain('secret-path-segment');
    });

    it('본문 값은 남지 않는다', async () => {
      await http().post('/api/v1/__test/echo').send({ name: 'body-secret-name', age: 3 }).expect(201);
      await settle();
      expect(output.text()).not.toContain('body-secret-name');
    });
  });
});
