/**
 * 전역 예외 필터 (00-common 5장·15장, 0-5 계획 4.3, QA Q-1).
 * ① 모든 예외를 평면 에러 본문 `{ status, code, message, requestId[, fieldErrors][, details] }`로 바꾼다.
 * ② 5xx만 error 로그를 남기고, 오류는 `summarizeErrorForLog()`로 정리한다(SQL·파라미터·sqlMessage·메시지 원문 없음).
 *
 * | 예외 | 응답 |
 * |---|---|
 * | `AppException` | 그 code (검증 실패 `VALIDATION_FAILED` + fieldErrors 포함) |
 * | Nest CSRF 거부(`ForbiddenException` + 고정 문구 2종) | 403 `CSRF_REJECTED` |
 * | 그 밖 `HttpException` (라우트 없음 404, body-parser JSON 파싱 400·크기 초과 413 등) | 상태별 공통 코드(`errorCodeForHttpStatus`) |
 * | DB를 쓸 수 없음(연결·풀 대기열·종료·시간 초과 1969) | 503 `SERVICE_UNAVAILABLE` |
 * | 그 밖 (처리 안 된 DB 오류 1062 등, 응답 직렬화 실패) | 500 `INTERNAL_ERROR` |
 *
 * 응답 `message`는 항상 code의 기본 문구다(예외 메시지·입력값·SQL을 응답에 넣지 않음).
 */
import { ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { type ApiErrorBody, ErrorCode, type FieldError } from '@academy/shared';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

import { summarizeErrorForLog } from '../logging/sanitize-error.js';
import { REQUEST_ID_HEADER, getRequestContextOf } from '../request-context/request-context.js';
import { AppException } from './app-exception.js';
import { isDbUnavailableError } from './db-error.js';
import { ERROR_DEFINITIONS, errorCodeForHttpStatus } from './error-messages.js';

/**
 * Nest 12.6.3 CSRF 거부 문구 (`@nestjs/core/security/cross-origin-protection.js` DENIED_MESSAGES).
 * 전용 예외 클래스가 없어 문구로 판별한다(0-5 계획 Q4). 문구가 바뀌면 spec 고정 테스트가 실패한다.
 */
export const NEST_CSRF_DENIED_MESSAGES: readonly string[] = [
  'Cross-origin request detected from Sec-Fetch-Site header',
  'Cross-origin request detected, and/or browser is out of date: Sec-Fetch-Site is missing, and Origin does not match Host',
];

export interface ResolvedError {
  code: ErrorCode;
  fieldErrors?: FieldError[];
  details?: Record<string, unknown>;
}

function isCsrfRejection(exception: HttpException): boolean {
  return exception.getStatus() === 403 && NEST_CSRF_DENIED_MESSAGES.includes(exception.message);
}

/** 예외 → 응답 code (+ fieldErrors·details) */
export function resolveError(exception: unknown): ResolvedError {
  if (exception instanceof AppException) {
    const resolved: ResolvedError = { code: exception.code };
    if (exception.fieldErrors !== undefined) resolved.fieldErrors = exception.fieldErrors;
    if (exception.details !== undefined) resolved.details = exception.details;
    return resolved;
  }
  if (exception instanceof HttpException) {
    if (isCsrfRejection(exception)) {
      return { code: ErrorCode.CSRF_REJECTED };
    }
    return { code: errorCodeForHttpStatus(exception.getStatus()) };
  }
  if (isDbUnavailableError(exception)) {
    return { code: ErrorCode.SERVICE_UNAVAILABLE };
  }
  return { code: ErrorCode.INTERNAL_ERROR };
}

export function buildErrorBody(resolved: ResolvedError, requestId: string): ApiErrorBody {
  const { status, message } = ERROR_DEFINITIONS[resolved.code];
  const body: ApiErrorBody = { status, code: resolved.code, message, requestId };
  if (resolved.fieldErrors !== undefined && resolved.fieldErrors.length > 0) body.fieldErrors = resolved.fieldErrors;
  if (resolved.details !== undefined) body.details = resolved.details;
  return body;
}

/**
 * 접두사 밖의 없는 경로(`/nope` 등) 404. Nest는 전역 접두사 아래와 `exclude` 경로에만 404 처리를 등록하므로
 * 그 밖의 경로는 Express 기본 HTML 404가 된다 → `init()` **뒤에** 맨 끝 미들웨어로 등록해 같은 평면 형식으로 답한다
 * (`installRootNotFoundHandler`, app.setup.ts).
 */
export function rootNotFoundHandler(req: Request, res: Response): void {
  let requestId = getRequestContextOf(req)?.requestId;
  if (requestId === undefined) {
    requestId = randomUUID();
    res.setHeader(REQUEST_ID_HEADER, requestId);
  }
  const body = buildErrorBody({ code: ErrorCode.NOT_FOUND }, requestId);
  res.status(body.status).json(body);
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request | undefined>();
    const response = http.getResponse<Response>();

    // 요청 ID: 요청 컨텍스트 미들웨어가 만든 값. 미들웨어보다 앞에서 실패한 경우에만 여기서 만든다
    let requestId = getRequestContextOf(request)?.requestId;
    if (requestId === undefined) {
      requestId = randomUUID();
      if (!response.headersSent) response.setHeader(REQUEST_ID_HEADER, requestId);
    }

    const resolved = resolveError(exception);
    const body = buildErrorBody(resolved, requestId);

    if (body.status >= 500) {
      // requestId는 로거가 ALS에서 붙이지만, 문맥이 끊긴 경로(본문 스트림 이벤트 등)를 위해 명시한다
      this.logger.error('요청 처리 실패', { requestId, status: body.status, code: body.code, error: summarizeErrorForLog(exception) });
    }

    if (response.headersSent) {
      // 이미 응답을 보내기 시작했으면 본문을 바꿀 수 없다 → 연결만 정리
      response.end();
      return;
    }
    this.adapterHost.httpAdapter.reply(response, body, body.status);
  }
}
