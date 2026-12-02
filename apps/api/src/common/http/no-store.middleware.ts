/**
 * `/api` 응답 전체에 `Cache-Control: no-store` (00-common 4장 — 개인정보 응답이 브라우저·프록시 캐시에 남지 않게).
 * 에러 응답·404에도 붙도록 라우트보다 먼저 `app.use()`로 등록한다. `/health`(접두사 밖)는 대상이 아니다.
 */
import type { NextFunction, Request, Response } from 'express';

/** Express 라우팅은 기본적으로 대소문자를 구분하지 않으므로(`/API/V1/...`도 같은 라우트) 비교도 대소문자 무시 (QA B3-3) */
export function isApiPath(path: string): boolean {
  const lower = path.toLowerCase();
  return lower === '/api' || lower.startsWith('/api/');
}

export function noStoreMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (isApiPath(req.path)) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}
