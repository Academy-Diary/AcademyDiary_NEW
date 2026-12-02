/**
 * 업무 예외 — 서비스·가드·파이프가 던지는 유일한 예외 (00-common 5.1, 0-5 계획 4.2).
 * 상태·기본 문구는 code로 정해진다(`ERROR_DEFINITIONS`). 메시지에 입력값을 넣지 않는다(코딩 규칙) — 그래서 문구 인자를 받지 않는다.
 * 전역 예외 필터가 `{ status, code, message, requestId, fieldErrors?, details? }`로 바꾼다.
 */
import { HttpException } from '@nestjs/common';
import type { ErrorCode, FieldError } from '@academy/shared';

import { ERROR_DEFINITIONS } from './error-messages.js';

export interface AppExceptionOptions {
  fieldErrors?: FieldError[];
  /** 기능 명세가 정의한 추가 정보만 */
  details?: Record<string, unknown>;
  /** 원인 (로그 요약에만 쓰이고 응답에는 나가지 않는다) */
  cause?: unknown;
}

export class AppException extends HttpException {
  readonly code: ErrorCode;
  readonly fieldErrors?: FieldError[];
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, options: AppExceptionOptions = {}) {
    const { status } = ERROR_DEFINITIONS[code];
    super(code, status, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppException';
    this.code = code;
    if (options.fieldErrors !== undefined) this.fieldErrors = options.fieldErrors;
    if (options.details !== undefined) this.details = options.details;
  }
}
