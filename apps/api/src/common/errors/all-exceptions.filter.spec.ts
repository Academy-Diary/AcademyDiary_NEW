import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { ApiErrorBodySchema } from '@academy/shared';
import { DrizzleQueryError } from 'drizzle-orm';

import { attachRequestContext, createRequestContext } from '../request-context/request-context.js';
import { AllExceptionsFilter, buildErrorBody, NEST_CSRF_DENIED_MESSAGES, resolveError } from './all-exceptions.filter.js';
import { AppException } from './app-exception.js';

describe('Nest CSRF 거부 문구 고정 (0-5 계획 Q4)', () => {
  it('설치된 @nestjs/core의 DENIED_MESSAGES와 같다 — Nest 업데이트로 바뀌면 실패', () => {
    const coreRoot = dirname(createRequire(import.meta.url).resolve('@nestjs/core/package.json'));
    const source = readFileSync(join(coreRoot, 'security/cross-origin-protection.js'), 'utf8');
    // 소스는 두 번째 문구를 두 줄로 나눠 이어 붙인다 → 공백·따옴표·+를 지운 형태로 비교
    const flat = source.replace(/'\s*\+\s*'/g, '');
    for (const message of NEST_CSRF_DENIED_MESSAGES) {
      expect(flat).toContain(`'${message}'`);
    }
  });
});

describe('resolveError', () => {
  it('AppException → 그 code·fieldErrors·details', () => {
    const fieldErrors = [{ field: 'name', code: 'REQUIRED' as const, message: '이름' }];
    expect(resolveError(new AppException('VALIDATION_FAILED', { fieldErrors, details: { a: 1 } }))).toEqual({
      code: 'VALIDATION_FAILED',
      fieldErrors,
      details: { a: 1 },
    });
  });

  it.each([
    ['라우트 없음', new NotFoundException('Cannot GET /x'), 'NOT_FOUND'],
    ['JSON 파싱 실패', new BadRequestException('Unexpected token'), 'BAD_REQUEST'],
    ['본문 크기', new PayloadTooLargeException(), 'PAYLOAD_TOO_LARGE'],
    ['CSRF 1', new ForbiddenException(NEST_CSRF_DENIED_MESSAGES[0]), 'CSRF_REJECTED'],
    ['CSRF 2', new ForbiddenException(NEST_CSRF_DENIED_MESSAGES[1]), 'CSRF_REJECTED'],
    ['그 밖 403', new ForbiddenException('Forbidden resource'), 'FORBIDDEN'],
    ['429', new HttpException('Too Many Requests', 429), 'RATE_LIMITED'],
    ['415', new HttpException('unsupported charset', 415), 'BAD_REQUEST'],
    ['연결 거부', Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }), 'SERVICE_UNAVAILABLE'],
    ['1969', new DrizzleQueryError('select sleep(?)', [9], Object.assign(new Error('x'), { errno: 1969 })), 'SERVICE_UNAVAILABLE'],
    ['풀 대기열', new Error('Queue limit reached.'), 'SERVICE_UNAVAILABLE'],
    ['1205', new DrizzleQueryError('update', [1], Object.assign(new Error('Lock wait timeout'), { errno: 1205 })), 'SERVICE_UNAVAILABLE'],
    ['1062', new DrizzleQueryError('insert', ['v'], Object.assign(new Error('Duplicate'), { errno: 1062 })), 'INTERNAL_ERROR'],
    ['일반 오류', new Error('boom'), 'INTERNAL_ERROR'],
    ['Error 아님', 'boom', 'INTERNAL_ERROR'],
  ] as const)('%s → %s', (_label, exception, code) => {
    expect(resolveError(exception).code).toBe(code);
  });
});

describe('buildErrorBody', () => {
  it('ApiErrorBodySchema 형식, message는 code 기본 문구, 빈 fieldErrors는 넣지 않음', () => {
    const body = buildErrorBody({ code: 'VALIDATION_FAILED', fieldErrors: [] }, 'rid');
    expect(body).toEqual({ status: 400, code: 'VALIDATION_FAILED', message: '입력 내용을 확인해 주세요.', requestId: 'rid' });
    expect(ApiErrorBodySchema.safeParse(body).success).toBe(true);
  });
});

describe('AllExceptionsFilter', () => {
  function setup(request: object = {}) {
    const reply = vi.fn();
    const response = { headersSent: false, setHeader: vi.fn(), end: vi.fn() };
    const filter = new AllExceptionsFilter({ httpAdapter: { reply } } as unknown as HttpAdapterHost);
    const host = { switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }) };
    const errorLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    return { filter, host: host as never, reply, response, errorLog };
  }

  afterEach(() => vi.restoreAllMocks());

  it('요청 컨텍스트의 요청 ID로 응답, 4xx는 error 로그 없음', () => {
    const request = {};
    const context = createRequestContext();
    attachRequestContext(request, context);
    const { filter, host, reply, errorLog } = setup(request);
    filter.catch(new NotFoundException(), host);
    expect(reply).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 404, requestId: context.requestId }), 404);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('컨텍스트가 없으면 요청 ID를 만들고 헤더에도 넣는다', () => {
    const { filter, host, reply, response } = setup();
    filter.catch(new NotFoundException(), host);
    const body = reply.mock.calls[0]![1] as { requestId: string };
    expect(response.setHeader).toHaveBeenCalledWith('X-Request-Id', body.requestId);
  });

  it('5xx는 정리된 요약만 error 로그, 응답에 원문 없음', () => {
    const { filter, host, reply, errorLog } = setup();
    const secret = 'secret@example.com';
    filter.catch(new DrizzleQueryError('insert', [secret], Object.assign(new Error(`Duplicate entry '${secret}'`), { errno: 1062, code: 'ER_DUP_ENTRY' })), host);
    expect(reply.mock.calls[0]![2]).toBe(500);
    expect(JSON.stringify(reply.mock.calls[0]![1])).not.toContain(secret);
    expect(errorLog).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(errorLog.mock.calls[0]);
    expect(logged).not.toContain(secret);
    expect(logged).toContain('"errno":1062');
  });

  it('이미 응답을 보내기 시작했으면 본문을 쓰지 않고 연결만 정리', () => {
    const { filter, host, reply, response } = setup();
    response.headersSent = true;
    filter.catch(new Error('late'), host);
    expect(reply).not.toHaveBeenCalled();
    expect(response.end).toHaveBeenCalled();
  });
});
