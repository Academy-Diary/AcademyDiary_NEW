/**
 * 상태 변경 요청은 JSON 본문만 받는다 (00-common 7.7-3, 0-5 계획 Q7 → 400 `BAD_REQUEST`).
 * - 대상: POST·PUT·PATCH·DELETE 중 **본문이 있는** 요청(`Transfer-Encoding`이 있거나 `Content-Length` > 0).
 *   본문 없는 상태 변경 요청은 허용(00-common 3장).
 * - 허용: 미디어 타입이 정확히 `application/json`(매개변수 `charset=utf-8` 등은 허용 — 문자 집합 검사는 body-parser가 한다).
 * - HTML 폼(`application/x-www-form-urlencoded`·`multipart/form-data`·`text/plain`)으로 위조한 요청을 본문 파싱 전에 막는다
 *   → 본문 파서보다 먼저 등록한다. 파일 업로드 경로가 생기면 그 명세에서 예외 목록을 정한다.
 */
import { ErrorCode } from '@academy/shared';
import type { NextFunction, Request, Response } from 'express';

import { AppException } from '../errors/app-exception.js';

const BODY_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * 본문이 있는지: `Transfer-Encoding`이 있거나 `Content-Length`가 0보다 큼.
 * `Content-Length`는 `1*DIGIT`이라 `0`·`00`·`000`은 모두 0바이트다(agy 4). 빈 값은 본문 없음, 숫자가 아닌 값은 본문 있음으로 본다
 * (Node HTTP 파서가 대부분 먼저 거부하지만, 통과한 경우 검사를 건너뛰지 않도록).
 */
export function hasRequestBody(headers: Request['headers']): boolean {
  if (headers['transfer-encoding'] !== undefined) {
    return true;
  }
  const length = headers['content-length']?.trim();
  if (length === undefined || length === '') {
    return false;
  }
  return /^\d+$/.test(length) ? /[1-9]/.test(length) : true;
}

export function isJsonMediaType(contentType: string | undefined): boolean {
  if (contentType === undefined) {
    return false;
  }
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}

export function jsonOnlyMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (BODY_METHODS.has(req.method) && hasRequestBody(req.headers) && !isJsonMediaType(req.headers['content-type'])) {
    next(new AppException(ErrorCode.BAD_REQUEST));
    return;
  }
  next();
}
