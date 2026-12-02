import { IdParamSchema, PageQuerySchema } from '@academy/shared';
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
