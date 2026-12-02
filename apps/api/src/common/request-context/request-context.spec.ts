import { EventEmitter } from 'node:events';

import type { NextFunction, Request, Response } from 'express';

import { getRequestContext, getRequestContextOf, runWithRequestContext, createRequestContext } from './request-context.js';
import { requestContextMiddleware, routePatternOf, UNMATCHED_ROUTE } from './request-context.middleware.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fakeExchange(headers: Record<string, string> = {}) {
  const req = { method: 'GET', headers, baseUrl: '', route: undefined } as unknown as Request;
  const res = Object.assign(new EventEmitter(), { statusCode: 200, setHeader: vi.fn(), writableFinished: true, headersSent: true }) as unknown as Response & {
    setHeader: ReturnType<typeof vi.fn>;
  };
  return { req, res };
}

describe('요청 컨텍스트', () => {
  it('요청마다 UUID v4, 클라이언트 X-Request-Id는 쓰지 않음', () => {
    const logger = { log: vi.fn() };
    const middleware = requestContextMiddleware(logger);
    const ids = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const { req, res } = fakeExchange({ 'x-request-id': 'client' });
      middleware(req, res, (() => undefined) as NextFunction);
      const id = res.setHeader.mock.calls[0]![1] as string;
      expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', id);
      expect(id).toMatch(UUID_V4);
      expect(getRequestContextOf(req)?.requestId).toBe(id);
      ids.add(id);
    }
    expect(ids.size).toBe(3);
  });

  it('next 이후 비동기 경계를 넘어 유지된다', async () => {
    const { req, res } = fakeExchange();
    let seen: string | undefined;
    await new Promise<void>((resolve) => {
      requestContextMiddleware({ log: vi.fn() })(req, res, (() => {
        setTimeout(async () => {
          await Promise.resolve();
          seen = getRequestContext()?.requestId;
          resolve();
        }, 1);
      }) as NextFunction);
    });
    expect(seen).toBe(getRequestContextOf(req)?.requestId);
    expect(getRequestContext()).toBeUndefined(); // 요청 밖
  });

  it('응답이 닫히면 접근 로그 1줄 — 정해진 필드만', () => {
    const logger = { log: vi.fn() };
    const { req, res } = fakeExchange();
    Object.assign(req, { baseUrl: '', route: { path: '/api/v1/lectures/:lectureId' }, originalUrl: '/api/v1/lectures/7?q=secret' });
    requestContextMiddleware(logger)(req, res, (() => undefined) as NextFunction);
    res.statusCode = 404;
    res.emit('close');
    res.emit('close');
    expect(logger.log).toHaveBeenCalledTimes(1);
    const [message, entry] = logger.log.mock.calls[0]!;
    expect(message).toBe('요청 처리');
    expect(Object.keys(entry as object).sort()).toEqual(
      ['aborted', 'academyId', 'durationMs', 'method', 'requestId', 'route', 'status', 'userId'].sort(),
    );
    expect(entry).toMatchObject({ method: 'GET', route: '/api/v1/lectures/:lectureId', status: 404, userId: null, academyId: null, aborted: false });
    expect(JSON.stringify(entry)).not.toContain('secret');
  });

  it('응답 전에 끊긴 요청: aborted true, 헤더도 못 보냈으면 status null (200 오인 방지)', () => {
    const logger = { log: vi.fn() };
    const { req, res } = fakeExchange();
    Object.assign(res, { writableFinished: false, headersSent: false });
    requestContextMiddleware(logger)(req, res, (() => undefined) as NextFunction);
    res.emit('close');
    expect(logger.log.mock.calls[0]![1]).toMatchObject({ aborted: true, status: null });

    const partial = fakeExchange();
    Object.assign(partial.res, { writableFinished: false, headersSent: true, statusCode: 206 });
    requestContextMiddleware(logger)(partial.req, partial.res, (() => undefined) as NextFunction);
    partial.res.emit('close');
    expect(logger.log.mock.calls[1]![1]).toMatchObject({ aborted: true, status: 206 });
  });

  it('routePatternOf: 라우트 없음·Nest 404 라우터(*path)는 (unmatched)', () => {
    expect(routePatternOf({ baseUrl: '', route: undefined } as unknown as Request)).toBe(UNMATCHED_ROUTE);
    expect(routePatternOf({ baseUrl: '/api/v1', route: { path: '*path' } } as unknown as Request)).toBe(UNMATCHED_ROUTE);
    expect(routePatternOf({ baseUrl: '/x', route: { path: '/a/:id' } } as unknown as Request)).toBe('/x/a/:id');
  });

  it('runWithRequestContext', () => {
    const context = createRequestContext();
    expect(runWithRequestContext(context, () => getRequestContext())).toBe(context);
  });
});
