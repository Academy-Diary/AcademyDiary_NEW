import { describe, expect, it } from 'vitest';

import {
  ACADEMY_STATE_ERROR_CODES,
  type AcademyStateErrorCode,
  ApiErrorBodySchema,
  ErrorCode,
  FieldErrorCode,
} from '../src/api/common/index.js';

describe('ErrorCode', () => {
  it('키와 값이 같다', () => {
    for (const [key, value] of Object.entries(ErrorCode)) {
      expect(value).toBe(key);
    }
    for (const [key, value] of Object.entries(FieldErrorCode)) {
      expect(value).toBe(key);
    }
  });

  it('00-common 5.3 공통 코드(0-5 Q4 CSRF_REJECTED, 1-1 ACADEMY_NOT_SELECTABLE 포함)를 모두 포함한다', () => {
    expect(Object.values(ErrorCode)).toEqual(
      expect.arrayContaining([
        'VALIDATION_FAILED',
        'BAD_REQUEST',
        'AUTH_REQUIRED',
        'AUTH_TOKEN_EXPIRED',
        'AUTH_TOKEN_INVALID',
        'AUTH_SESSION_REVOKED',
        'AUTH_INVALID_CREDENTIALS',
        'AUTH_REFRESH_INVALID',
        'AUTH_REFRESH_REUSED',
        'AUTH_REFRESH_CONCURRENT',
        'FORBIDDEN',
        'CSRF_REJECTED',
        'ACADEMY_NOT_SELECTED',
        'ACADEMY_PENDING',
        'ACADEMY_REJECTED',
        'ACADEMY_SUSPENDED',
        'MEMBERSHIP_PENDING',
        'MEMBERSHIP_REJECTED',
        'MEMBERSHIP_INACTIVE',
        'CONSENT_PENDING',
        'NOT_FOUND',
        'ACADEMY_NOT_SELECTABLE',
        'STATE_CONFLICT',
        'IDEMPOTENCY_KEY_REUSED',
        'IDEMPOTENCY_IN_PROGRESS',
        'PAYLOAD_TOO_LARGE',
        'RATE_LIMITED',
        'INTERNAL_ERROR',
        'UPSTREAM_ERROR',
        'SERVICE_UNAVAILABLE',
      ]),
    );
    expect(Object.keys(ErrorCode)).toHaveLength(30);
  });

  it('학원 상태 403 코드는 좁은 리터럴 타입이다', () => {
    // 타입 검사: 8개 밖의 코드는 AcademyStateErrorCode에 할당할 수 없다
    const ok: AcademyStateErrorCode = 'ACADEMY_PENDING';
    // @ts-expect-error FORBIDDEN은 학원 상태 코드가 아니다
    const ng: AcademyStateErrorCode = 'FORBIDDEN';
    expect([ok, ng]).toHaveLength(2);
  });

  it('학원 상태 403 코드는 00-common 5.3 우선순위 순서다', () => {
    expect(ACADEMY_STATE_ERROR_CODES).toEqual([
      'CONSENT_PENDING',
      'ACADEMY_NOT_SELECTED',
      'MEMBERSHIP_INACTIVE',
      'ACADEMY_SUSPENDED',
      'ACADEMY_REJECTED',
      'ACADEMY_PENDING',
      'MEMBERSHIP_REJECTED',
      'MEMBERSHIP_PENDING',
    ]);
  });
});

describe('ApiErrorBodySchema', () => {
  const base = {
    status: 400,
    code: 'VALIDATION_FAILED',
    message: '입력 내용을 확인해 주세요.',
    requestId: '6f1c2b1e-3a4d-4c5e-9f60-7a8b9c0d1e2f',
  };

  it('fieldErrors·details 없이도 통과한다', () => {
    expect(ApiErrorBodySchema.parse(base)).toEqual(base);
  });

  it('fieldErrors를 받는다', () => {
    const body = {
      ...base,
      fieldErrors: [{ field: 'children.1.name', code: 'REQUIRED', message: '이름을 입력해 주세요' }],
    };
    expect(ApiErrorBodySchema.parse(body)).toEqual(body);
  });

  it('등록되지 않은 code·fieldErrors code는 거부한다', () => {
    expect(ApiErrorBodySchema.safeParse({ ...base, code: 'UNKNOWN' }).success).toBe(false);
    expect(
      ApiErrorBodySchema.safeParse({
        ...base,
        fieldErrors: [{ field: 'a', code: 'NOPE', message: 'x' }],
      }).success,
    ).toBe(false);
  });

  it.each(['status', 'code', 'message', 'requestId'] as const)('%s가 없으면 거부한다', (key) => {
    const body: Record<string, unknown> = { ...base };
    delete body[key];
    const result = ApiErrorBodySchema.safeParse(body);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([key]);
  });

  it.each([200, 302, 399, 600, -1, 400.5])('status는 400~599 정수만 (%s 거부)', (status) => {
    expect(ApiErrorBodySchema.safeParse({ ...base, status }).success).toBe(false);
  });

  it.each([400, 403, 429, 500, 599])('status %s 통과', (status) => {
    expect(ApiErrorBodySchema.safeParse({ ...base, status }).success).toBe(true);
  });
});
