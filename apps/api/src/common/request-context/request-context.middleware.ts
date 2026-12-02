/**
 * 요청 컨텍스트 미들웨어 — 요청 ID 생성·응답 헤더·접근 로그 1줄 (00-common 15장).
 * `configureApp()`이 `app.use()`로 **가장 먼저** 등록한다(본문 파서보다 앞 → JSON 파싱 실패·404 응답에도 요청 ID가 붙는다).
 *
 * 접근 로그 필드: requestId, method, route(라우트 패턴 — 예: `/api/v1/lectures/:lectureId`), status, durationMs, userId, academyId, aborted.
 * - `aborted`: 응답을 끝까지 보내기 전에 연결이 끊겼으면 true(agy 5·QA B3-9). 이때 헤더도 못 보냈으면 `status`는 null
 *   (Express 기본값 200이 성공으로 오인되지 않게). 헤더는 보냈으면 보낸 status.
 * **실제 URL·쿼리 문자열·본문·헤더 값은 남기지 않는다**(검색어에 이름·전화번호가 들어갈 수 있음, 15.2).
 * 일치하는 라우트가 없으면 route는 `(unmatched)` — 요청 경로 원문을 대신 쓰지 않는다.
 */
import type { LoggerService } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import {
  REQUEST_ID_HEADER,
  attachRequestContext,
  createRequestContext,
  runWithRequestContext,
  type RequestContext,
} from './request-context.js';

export const UNMATCHED_ROUTE = '(unmatched)';

/**
 * Nest가 전역 접두사 아래 "라우트 없음"(404) 처리에 쓰는 라우트 패턴
 * (`@nestjs/platform-express` 12.6.3 `setNotFoundHandler`: `router.all('*path', handler)`). 실제 라우트가 아니므로 unmatched로 본다.
 */
const NEST_NOT_FOUND_ROUTE_PATH = '*path';

/** Express가 매칭한 라우트 패턴 (`baseUrl` + `route.path`). 없거나 Nest 404 처리용이면 `(unmatched)` */
export function routePatternOf(req: Pick<Request, 'baseUrl' | 'route'>): string {
  const path: unknown = (req.route as { path?: unknown } | undefined)?.path;
  if (typeof path !== 'string' || path === NEST_NOT_FOUND_ROUTE_PATH) {
    return UNMATCHED_ROUTE;
  }
  return `${req.baseUrl ?? ''}${path}`;
}

export interface AccessLogEntry {
  requestId: string;
  method: string;
  route: string;
  /** 보낸 HTTP 상태. 헤더를 보내기 전에 끊겼으면 null */
  status: number | null;
  durationMs: number;
  userId: number | null;
  academyId: number | null;
  /** 응답 완료 전에 연결이 끊김 */
  aborted: boolean;
}

export function buildAccessLogEntry(req: Request, res: Response, context: RequestContext, now: number): AccessLogEntry {
  return {
    requestId: context.requestId,
    method: req.method,
    route: routePatternOf(req),
    status: res.writableFinished || res.headersSent ? res.statusCode : null,
    durationMs: Math.round(now - context.startedAt),
    userId: context.userId,
    academyId: context.academyId,
    aborted: !res.writableFinished,
  };
}

/** @param logger 접근 로그용 (context는 로거 쪽에서 정한다 — 기본 `new Logger('Access')`) */
export function requestContextMiddleware(logger: Pick<LoggerService, 'log'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const context = createRequestContext();
    attachRequestContext(req, context);
    res.setHeader(REQUEST_ID_HEADER, context.requestId);
    // 'close'는 정상 완료·연결 끊김 모두에서 한 번 온다 → 요청당 정확히 1줄
    res.once('close', () => {
      logger.log('요청 처리', buildAccessLogEntry(req, res, context, performance.now()));
    });
    runWithRequestContext(context, next);
  };
}
