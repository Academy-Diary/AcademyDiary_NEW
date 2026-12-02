/**
 * 로그용 오류 요약 (QA Q-1, 00-common 15.3).
 *
 * 남기지 않는 것
 * - `DrizzleQueryError`: `message`·`stack`(첫 줄이 메시지)에 `Failed query: <SQL>\nparams: <값>`이 들어간다. `params`·`query`도 금지.
 * - mysql2 오류: `message`·`sqlMessage`에 값이 들어간다(1062 `Duplicate entry '<이메일>' ...`), `sql`에 SQL 원문.
 * - Node 시스템 오류(`ECONNREFUSED` 등): 메시지에 접속 주소가 들어간다.
 * - 그 밖 오류의 메시지: 라이브러리가 입력값을 넣을 수 있다(예: JSON.parse) → 메시지 줄은 빼고 스택 프레임(`at ...`)만.
 *
 * 남기는 것
 * - 원인 체인(`cause`, 최대 5단계)에서 errno·code·sqlState 중 하나라도 있는 오류를 만나면 **그 값들과 오류 이름만**.
 * - 없으면 바깥 오류의 이름 + 스택 프레임.
 * - mysql2 풀의 코드 없는 오류(`Queue limit reached.`·`Pool is closed.` 등)는 고정 문구라 `poolError`로 남긴다(db-error.ts).
 */
import { HttpException } from '@nestjs/common';

import { causeChain } from '../errors/cause-chain.js';
import { classifyPoolMessage, type PoolErrorKind } from '../errors/db-error.js';

export interface DbErrorTags {
  name: string;
  errno?: number;
  code?: string;
  sqlState?: string;
}

export interface ErrorLogSummary {
  /** 바깥 오류 이름 (Error가 아니면 typeof 값) */
  name: string;
  /** 원인 체인에서 찾은 DB·시스템 오류 태그 */
  db?: DbErrorTags;
  /** mysql2 풀의 코드 없는 오류 종류 */
  poolError?: PoolErrorKind;
  /** 스택 프레임만 (메시지 줄 제외). DB·풀 오류면 넣지 않는다 */
  stack?: string;
  /** 메시지를 남겨도 안전한 것으로 확인된 오류의 메시지 (응답 직렬화 실패 — 스키마 문구만, 입력값 없음) */
  message?: string;
}

/** 오류 이름. `name`을 따로 정하지 않은 하위 클래스(drizzle-orm 0.45.4 `DrizzleQueryError` 등)는 생성자 이름 */
export function errorName(value: unknown): string {
  if (value instanceof Error) {
    if (value.name && value.name !== 'Error') {
      return value.name;
    }
    const ctorName: unknown = (value.constructor as { name?: unknown } | undefined)?.name;
    return typeof ctorName === 'string' && ctorName !== '' ? ctorName : 'Error';
  }
  return value === null ? 'null' : typeof value;
}

/**
 * DB·시스템 오류의 code로 보는 형식: mysql2 서버 오류(`ER_*`)·프로토콜(`PROTOCOL_*`)·핸드셰이크(`HANDSHAKE_*`),
 * Node 시스템 오류(`ECONNREFUSED`·`ETIMEDOUT` 등 `E` + 대문자·숫자). Node 내부 `ERR_*`는 해당하지 않는다(밑줄 포함).
 */
const DB_OR_SYSTEM_CODE = /^(?:(?:ER|PROTOCOL|HANDSHAKE)_[A-Z0-9_]+|E[A-Z0-9]{2,})$/;

/**
 * DB·시스템 오류이면 errno·code·sqlState만 꺼낸다 (아니면 undefined).
 * 판별: errno(number) 또는 sqlState(string)가 있거나, code가 DB·시스템 형식일 때.
 * `HttpException`(AppException 포함)은 `code`가 업무 코드라 제외한다 — 그 원인(cause)은 체인에서 계속 살핀다(agy 1).
 */
export function extractDbTags(value: unknown): DbErrorTags | undefined {
  if (typeof value !== 'object' || value === null || value instanceof HttpException) {
    return undefined;
  }
  const { errno, code, sqlState } = value as { errno?: unknown; code?: unknown; sqlState?: unknown };
  const hasErrno = typeof errno === 'number';
  const hasSqlState = typeof sqlState === 'string' && sqlState !== '';
  const hasDbCode = typeof code === 'string' && DB_OR_SYSTEM_CODE.test(code);
  if (!hasErrno && !hasSqlState && !hasDbCode) {
    return undefined;
  }
  const tags: DbErrorTags = { name: errorName(value) };
  if (hasErrno) tags.errno = errno;
  if (typeof code === 'string' && code !== '' && (hasDbCode || hasErrno || hasSqlState)) tags.code = code;
  if (hasSqlState) tags.sqlState = sqlState;
  return tags;
}

/** V8 스택 프레임 줄 (`    at fn (file:1:2)`, `    at file:1:2`, `    at fn (native)` 등) */
const STACK_FRAME = /^ {4}at (?:.+ \((?:.+:\d+:\d+|native|<anonymous>)\)|.+:\d+:\d+|<anonymous>)$/;

/**
 * 스택에서 프레임 줄만 남긴다. 메시지(여러 줄일 수 있음)에 `    at ...`처럼 보이는 줄이 섞여도 통과하지 않도록
 * ① 스택 머리(`<이름>: <메시지>`)를 먼저 잘라내고 ② V8 프레임 형식인 줄만 남긴다(agy 7).
 */
export function stackFramesOnly(error: unknown): string | undefined {
  if (!(error instanceof Error) || typeof error.stack !== 'string') {
    return undefined;
  }
  let body = error.stack;
  const header = error.message === '' ? error.name : `${error.name}: ${error.message}`;
  if (body.startsWith(header)) {
    body = body.slice(header.length);
  } else if (error.message !== '' && body.includes(error.message)) {
    // 머리 형식이 다르면(이름을 바꾼 경우 등) 메시지가 끝나는 곳까지 버린다
    body = body.slice(body.indexOf(error.message) + error.message.length);
  }
  const frames = body.split('\n').filter((line) => STACK_FRAME.test(line));
  return frames.length > 0 ? frames.join('\n') : undefined;
}

const SERIALIZATION_FAILED_PREFIX = 'Serialization failed: ';

export function summarizeErrorForLog(error: unknown): ErrorLogSummary {
  const summary: ErrorLogSummary = { name: errorName(error) };
  for (const link of causeChain(error)) {
    const tags = extractDbTags(link);
    if (tags) {
      summary.db = tags;
      return summary;
    }
    const pool = link instanceof Error ? classifyPoolMessage(link) : undefined;
    if (pool) {
      summary.poolError = pool;
      return summary;
    }
  }
  if (error instanceof Error) {
    const stack = stackFramesOnly(error);
    if (stack !== undefined) summary.stack = stack;
    // Nest StandardSchemaSerializerInterceptor의 실패 메시지는 스키마 문구만 담는다(Zod는 issue에서 입력값을 제거) → 원인 파악용으로 남김
    if (error.constructor === Error && error.message.startsWith(SERIALIZATION_FAILED_PREFIX)) {
      summary.message = error.message;
    }
  }
  return summary;
}
