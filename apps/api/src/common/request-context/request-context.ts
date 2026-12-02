/**
 * 요청 컨텍스트 (00-common 15.1, 0-5 계획 4.2).
 * - 요청마다 서버가 UUID v4 요청 ID를 만든다(클라이언트가 보낸 `X-Request-Id`는 쓰지 않음 — 로그 오염 방지, 계획 Q5).
 * - `AsyncLocalStorage`(Node 내장)로 비동기 경계를 넘어 전달 → 로거가 모든 줄에 요청 ID를 붙인다.
 * - `userId`·`academyId`는 1-1 인증 가드가 채운다(지금은 null).
 * - 같은 객체를 요청 객체에도 붙여 둔다: 스트림 이벤트처럼 ALS 문맥이 끊기는 경로(예외 필터 등)에서도 요청 ID를 찾을 수 있게.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export interface RequestContext {
  readonly requestId: string;
  /** 인증된 사용자 id (1-1 AuthGuard가 채움) */
  userId: number | null;
  /** 활성 학원 id (1-1 AcademyGuard가 채움) */
  academyId: number | null;
  /** `performance.now()` 기준 시작 시각 (접근 로그 durationMs 계산용) */
  readonly startedAt: number;
}

/** 응답 헤더 이름 (CORS 노출 헤더에도 넣는다 — B4) */
export const REQUEST_ID_HEADER = 'X-Request-Id';

const storage = new AsyncLocalStorage<RequestContext>();

/** 요청 객체에 컨텍스트를 붙이는 키 (문자열 키와 충돌하지 않게 Symbol) */
const CONTEXT_KEY = Symbol.for('academy-diary.request-context');

type WithContext = { [CONTEXT_KEY]?: RequestContext };

export function createRequestContext(): RequestContext {
  return { requestId: randomUUID(), userId: null, academyId: null, startedAt: performance.now() };
}

/** `fn`을 컨텍스트 안에서 실행한다 */
export function runWithRequestContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

/** 현재 비동기 문맥의 요청 컨텍스트 (요청 밖이면 undefined) */
export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

export function attachRequestContext(request: object, context: RequestContext): void {
  (request as WithContext)[CONTEXT_KEY] = context;
}

/** 요청 객체에 붙은 컨텍스트 (없으면 현재 ALS 문맥) */
export function getRequestContextOf(request: object | undefined): RequestContext | undefined {
  return (request as WithContext | undefined)?.[CONTEXT_KEY] ?? storage.getStore();
}
