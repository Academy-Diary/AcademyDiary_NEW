// QueryClient 기본값 — 5xx·시간 초과만 1회 재시도 (frontend-stack 3.3)
import { describe, expect, it } from 'vitest';

import { ApiError, NetworkError, TimeoutError } from '../http/errors.js';
import { createAppQueryClient, shouldRetryQuery } from './query-client.js';
import { queryKeys } from './keys.js';

const apiError = (status: number, invalidResponse = false) =>
  new ApiError({ status, code: 'X', message: 'm', requestId: null, invalidResponse });

describe('조회 재시도 규칙', () => {
  it('5xx·시간 초과는 1번만 재시도', () => {
    expect(shouldRetryQuery(0, apiError(500))).toBe(true);
    expect(shouldRetryQuery(0, apiError(503))).toBe(true);
    expect(shouldRetryQuery(0, new TimeoutError())).toBe(true);
    expect(shouldRetryQuery(1, apiError(500))).toBe(false);
  });

  it('4xx·네트워크 오류·응답 형식 오류는 재시도하지 않음', () => {
    for (const status of [400, 401, 403, 404, 409, 429])
      expect(shouldRetryQuery(0, apiError(status))).toBe(false);
    expect(shouldRetryQuery(0, new NetworkError())).toBe(false);
    expect(shouldRetryQuery(0, apiError(200, true))).toBe(false);
    expect(shouldRetryQuery(0, new Error('x'))).toBe(false);
  });

  it('변경(mutation)은 재시도하지 않음', () => {
    expect(createAppQueryClient().getDefaultOptions().mutations?.retry).toBe(false);
  });
});

describe('쿼리 키', () => {
  it('학원 데이터는 ["academy", id]로 시작', () => {
    expect(queryKeys.academy(3)).toEqual(['academy', 3]);
    expect(queryKeys.session()).toEqual(['session']);
  });
});
