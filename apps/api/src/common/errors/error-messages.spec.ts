import { ErrorCode } from '@academy/shared';

import { ERROR_DEFINITIONS, errorCodeForHttpStatus } from './error-messages.js';

describe('ERROR_DEFINITIONS (00-common 5.3)', () => {
  it('모든 ErrorCode에 상태·한국어 문구가 있다', () => {
    for (const code of Object.values(ErrorCode)) {
      const def = ERROR_DEFINITIONS[code];
      expect(def.status).toBeGreaterThanOrEqual(400);
      expect(def.message.length).toBeGreaterThan(0);
    }
    expect(Object.keys(ERROR_DEFINITIONS).sort()).toEqual(Object.values(ErrorCode).sort());
  });

  it.each([
    ['VALIDATION_FAILED', 400, '입력 내용을 확인해 주세요.'],
    ['BAD_REQUEST', 400, '요청을 처리하지 못했어요. 다시 시도해 주세요.'],
    ['CSRF_REJECTED', 403, '요청을 처리하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.'],
    ['NOT_FOUND', 404, '찾을 수 없는 항목이에요.'],
    ['AUTH_REFRESH_CONCURRENT', 409, '잠시 후 다시 시도해 주세요.'],
    // 01-auth 10장 — 신규 코드·designer 7.1 확정 문구
    ['ACADEMY_NOT_SELECTABLE', 409, '지금은 이 학원으로 전환할 수 없어요.'],
    ['IDEMPOTENCY_KEY_REUSED', 409, '이미 처리된 요청이 있어요. 새로고침해서 결과를 확인한 뒤 다시 시도해 주세요.'],
    ['IDEMPOTENCY_IN_PROGRESS', 409, '요청을 처리하고 있어요. 잠시 뒤 새로고침해서 결과를 확인해 주세요.'],
    ['PAYLOAD_TOO_LARGE', 413, '파일이 너무 커요.'],
    ['RATE_LIMITED', 429, '요청이 많아 잠시 막혔어요. 잠시 후 다시 시도해 주세요.'],
    ['SERVICE_UNAVAILABLE', 503, '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'],
  ] as const)('%s → %d', (code, status, message) => {
    expect(ERROR_DEFINITIONS[code]).toEqual({ status, message });
  });
});

describe('errorCodeForHttpStatus', () => {
  it.each([
    [400, 'BAD_REQUEST'],
    [401, 'AUTH_REQUIRED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'STATE_CONFLICT'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [429, 'RATE_LIMITED'],
    [415, 'BAD_REQUEST'], // 표에 없는 4xx
    [405, 'BAD_REQUEST'],
    [500, 'INTERNAL_ERROR'],
    [502, 'UPSTREAM_ERROR'],
    [503, 'SERVICE_UNAVAILABLE'],
    [504, 'INTERNAL_ERROR'], // 표에 없는 5xx
  ])('%d → %s', (status, code) => {
    expect(errorCodeForHttpStatus(status)).toBe(code);
  });
});
