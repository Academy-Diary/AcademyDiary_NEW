import { IdParamSchema, LoginRequestSchema, LogoutRequestSchema, PageQuerySchema, RefreshRequestSchema } from '@academy/shared';
import { z } from 'zod';

import { AppException } from '../errors/app-exception.js';
import { AppValidationPipe } from './validation.pipe.js';

describe('AppValidationPipe', () => {
  const pipe = new AppValidationPipe();

  it('schema가 없으면 검증하지 않고 그대로 (부모 동작)', async () => {
    const value = { anything: 1 };
    expect(await pipe.transform(value, { type: 'body' })).toBe(value);
  });

  it('성공하면 변환된 값 (strip·기본값·숫자 변환)', async () => {
    expect(await pipe.transform({ page: '2', extra: 'x' }, { type: 'query', schema: PageQuerySchema })).toEqual({
      page: 2,
      size: 20,
    });
    expect(await pipe.transform('15', { type: 'param', data: 'lectureId', schema: IdParamSchema })).toBe(15);
  });

  it('본문 없는 POST(req.body undefined)는 재발급·로그아웃 스키마에서 {}로 통과 (01-auth 3.2·3.5, agy A1)', async () => {
    expect(await pipe.transform(undefined, { type: 'body', schema: LogoutRequestSchema })).toEqual({});
    expect(await pipe.transform(undefined, { type: 'body', schema: RefreshRequestSchema })).toEqual({});
    // 로그인은 본문 필수 — 그대로 400
    const error = await pipe.transform(undefined, { type: 'body', schema: LoginRequestSchema }).catch((e: unknown) => e);
    expect((error as AppException).code).toBe('VALIDATION_FAILED');
  });

  it('로그인 loginId 공백뿐 → REQUIRED + 필수 문구 (01-auth 3.1, QA Y-1)', async () => {
    const body = { loginId: '   ', password: 'x', product: 'WEB', refreshTransport: 'COOKIE' };
    const error = await pipe.transform(body, { type: 'body', schema: LoginRequestSchema }).catch((e: unknown) => e);
    expect((error as AppException).fieldErrors).toEqual([
      { field: 'loginId', code: 'REQUIRED', message: '아이디를 입력해 주세요' },
    ]);
  });

  it('로그인 길이 초과 → TOO_LONG + 지정 문구 (사용자 결정 S-1)', async () => {
    const body = { loginId: 'a'.repeat(31), password: 'p'.repeat(129), product: 'WEB', refreshTransport: 'COOKIE' };
    const error = await pipe.transform(body, { type: 'body', schema: LoginRequestSchema }).catch((e: unknown) => e);
    expect((error as AppException).fieldErrors).toEqual([
      { field: 'loginId', code: 'TOO_LONG', message: '아이디는 30자 이하로 입력해 주세요' },
      { field: 'password', code: 'TOO_LONG', message: '비밀번호는 128자 이하로 입력해 주세요' },
    ]);
  });

  it('실패하면 AppException(VALIDATION_FAILED) + fieldErrors, 경로 변수 이름이 field', async () => {
    const error = await pipe
      .transform('0', { type: 'param', data: 'lectureId', schema: IdParamSchema })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).code).toBe('VALIDATION_FAILED');
    expect((error as AppException).getStatus()).toBe(400);
    // B1 이월 R1-1: 문자열 '0'도 OUT_OF_RANGE
    expect((error as AppException).fieldErrors).toEqual([
      { field: 'lectureId', code: 'OUT_OF_RANGE', message: '올바른 ID가 아니에요.' },
    ]);
  });

  it('__proto__ 키를 제거한 뒤 검증한다 (부모 stripProtoKeys)', async () => {
    const value = JSON.parse('{"name":"a","__proto__":{"polluted":true}}') as Record<string, unknown>;
    const result = await pipe.transform(value, { type: 'body', schema: z.looseObject({ name: z.string() }) });
    expect(Object.keys(result)).toEqual(['name']);
  });

  it('custom 데코레이터 파라미터는 검증하지 않는다 (validateCustomDecorators 기본 false)', async () => {
    expect(await pipe.transform('x', { type: 'custom', schema: IdParamSchema })).toBe('x');
  });
});
