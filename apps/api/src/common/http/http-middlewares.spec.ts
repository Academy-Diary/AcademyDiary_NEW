import type { NextFunction, Request, Response } from 'express';

import { AppException } from '../errors/app-exception.js';
import { hasRequestBody, isJsonMediaType, jsonOnlyMiddleware } from './json-only.middleware.js';
import { isApiPath, noStoreMiddleware } from './no-store.middleware.js';

describe('JSON 전용 검사 (계획 Q7 → 400 BAD_REQUEST)', () => {
  const run = (method: string, headers: Record<string, string>) => {
    const next = vi.fn();
    jsonOnlyMiddleware({ method, headers } as unknown as Request, {} as Response, next as NextFunction);
    return next.mock.calls[0]?.[0] as unknown;
  };

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s + 본문 + JSON 아님 → AppException(BAD_REQUEST)', (method) => {
    const error = run(method, { 'content-type': 'text/plain', 'content-length': '3' });
    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).code).toBe('BAD_REQUEST');
  });

  it('허용: JSON(charset 포함·대소문자), 본문 없음, GET', () => {
    expect(run('POST', { 'content-type': 'application/json', 'content-length': '2' })).toBeUndefined();
    expect(run('POST', { 'content-type': 'Application/JSON; charset=utf-8', 'transfer-encoding': 'chunked' })).toBeUndefined();
    expect(run('POST', {})).toBeUndefined();
    expect(run('POST', { 'content-length': '0', 'content-type': 'text/plain' })).toBeUndefined();
    expect(run('GET', { 'content-type': 'text/plain', 'content-length': '3' })).toBeUndefined();
  });

  it('거부: Content-Type 없음, 폼, JSON 비슷한 다른 타입', () => {
    for (const type of [undefined, 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonx', 'text/json']) {
      const headers: Record<string, string> = { 'content-length': '5' };
      if (type) headers['content-type'] = type;
      expect(run('POST', headers)).toBeInstanceOf(AppException);
    }
  });

  it('헬퍼', () => {
    expect(hasRequestBody({ 'transfer-encoding': 'chunked' })).toBe(true);
    expect(hasRequestBody({ 'content-length': '0' })).toBe(false);
    expect(hasRequestBody({ 'content-length': '00' })).toBe(false); // agy 4
    expect(hasRequestBody({ 'content-length': ' 000 ' })).toBe(false);
    expect(hasRequestBody({ 'content-length': '' })).toBe(false);
    expect(hasRequestBody({ 'content-length': '010' })).toBe(true);
    expect(hasRequestBody({ 'content-length': 'abc' })).toBe(true);
    expect(hasRequestBody({})).toBe(false);
    expect(isJsonMediaType(undefined)).toBe(false);
    expect(isJsonMediaType(' application/json ;charset=utf-8')).toBe(true);
  });
});

describe('no-store', () => {
  it('/api 아래만 Cache-Control: no-store', () => {
    for (const [path, expected] of [
      ['/api/v1/lectures', true],
      ['/api', true],
      ['/API/V1/users/me', true], // QA B3-3
      ['/Api', true],
      ['/health', false],
      ['/apix', false],
    ] as const) {
      const setHeader = vi.fn();
      const next = vi.fn();
      noStoreMiddleware({ path } as Request, { setHeader } as unknown as Response, next);
      expect(setHeader.mock.calls.length > 0).toBe(expected);
      if (expected) expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(next).toHaveBeenCalledOnce();
      expect(isApiPath(path)).toBe(expected);
    }
  });
});

describe('AppException', () => {
  it('상태는 code 표에서, 메시지는 code (입력값 받지 않음), cause는 보관', () => {
    const cause = new Error('원인');
    const error = new AppException('STATE_CONFLICT', { cause });
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('STATE_CONFLICT');
    expect(error.cause).toBe(cause);
    expect(error.name).toBe('AppException');
    expect(new AppException('NOT_FOUND').fieldErrors).toBeUndefined();
  });
});
