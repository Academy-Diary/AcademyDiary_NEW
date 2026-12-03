/**
 * 앱 로거 — Nest 내장 `ConsoleLogger` 확장 (00-common 15.2, 새 의존성 없음).
 * - 요청 처리 중 남기는 모든 줄에 요청 ID(`requestId`)를 붙인다(AsyncLocalStorage).
 * - `LOG_FORMAT=json`이면 JSON 한 줄 형식(`json: true`), 그 밖은 사람이 읽는 형식.
 * - 로그에 넣는 값의 규칙(비밀값·본문·쿼리·DB 파라미터 금지)은 호출하는 쪽 책임이다.
 * - 방어선(QA B3-2): 로거가 `Error`를 직접 받으면(Nest 내부 `this.logger.error(err)` — 스트리밍 응답 도중 오류·수명주기 훅 등)
 *   메시지·스택 원문 대신 `summarizeErrorForLog()` 요약을 `params.error`로 남기고, 메시지는 오류 이름으로 바꾼다.
 *   params·메시지 안의 plain object·배열·Map·Set에 중첩된 `Error`도 깊이 제한·순환 가드를 두고 같은 요약으로 바꾼다(agy B4 #2),
 *   그 밖의 클래스 인스턴스는 `[객체: 이름]`으로 바꾼다(QA B5 Y1). 정리 과정은 getter를 부르지 않고 예외를 던지지 않는다(QA B5 Y2).
 *   스택 문자열 인자는 V8 프레임 줄만 남긴다.
 * - 메시지의 Error 요약은 `params.error`에 둔다. 호출자가 params에 `error`를 이미 넣었으면 그 값은 그대로 두고
 *   메시지 쪽 요약을 `params.messageError`에 둔다(어느 쪽도 덮어쓰지 않는다).
 */
import { ConsoleLogger, type LogLevel } from '@nestjs/common';

import { getRequestContext } from '../request-context/request-context.js';
import { summarizeErrorForLog } from './sanitize-error.js';

/** 로그 형식. 환경변수 `LOG_FORMAT` 해석·검증은 `config/app-config.ts` */
export type LogFormat = 'text' | 'json';

export class AppLogger extends ConsoleLogger {
  constructor(format: LogFormat = 'text') {
    super({ json: format === 'json', colors: format === 'json' ? false : undefined });
  }

  /**
   * Nest는 메시지 뒤의 plain object 인자를 `Object.assign`으로 합쳐 params를 만든다 — 이때 getter가 불린다.
   * 합치기 전에 plain object 인자를 getter 없는 사본(접근자는 `NESTED_GETTER`)으로 바꿔 로그 호출이 던지지 않게 한다(QA B5 Y2).
   */
  protected override getContextAndMessagesToPrint(args: unknown[]) {
    const safeArgs = args.map((arg, index) => (index > 0 ? shallowCopyWithoutGetters(arg) : arg));
    return super.getContextAndMessagesToPrint(safeArgs);
  }

  protected override printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
    params?: Record<string, any>,
  ): void {
    let prepared: { messages: unknown[]; stack: unknown; params: Record<string, any> | undefined };
    try {
      prepared = prepareForPrint(messages, errorStack, params);
    } catch {
      prepared = { messages: [LOG_PREPARE_FAILED], stack: undefined, params: requestIdParams() };
    }
    try {
      super.printMessages(prepared.messages, context, logLevel, writeStreamType, prepared.stack, prepared.params);
    } catch {
      // 로그 출력이 실패해도 호출한 쪽(예외 필터·종료 훅)의 흐름을 끊지 않는다
      writeFallback(writeStreamType);
    }
  }

  /** text 형식에서 `error(msg, stack)`의 스택을 따로 출력하는 경로도 같은 정리를 거친다 */
  protected override printStackTrace(stack: string): void {
    const safe = sanitizeStack(stack);
    if (typeof safe === 'string') {
      super.printStackTrace(safe);
    }
  }
}

/** 중첩 Error를 찾아 들어가는 최대 깊이. 넘는 값은 통째로 `NESTED_TOO_DEEP`으로 바꾼다(그 안의 Error가 새지 않도록) */
export const MAX_REDACT_DEPTH = 5;
export const NESTED_TOO_DEEP = '[생략: 깊이 초과]';
export const NESTED_CIRCULAR = '[생략: 순환 참조]';
/** 접근자 속성(getter)은 값을 읽지 않는다 — 읽는 순간 예외·부수효과가 날 수 있다(QA B5 Y2) */
export const NESTED_GETTER = '[생략: getter]';
/** 값을 읽거나 요약하다 예외가 난 자리 */
export const NESTED_UNREADABLE = '[생략: 읽기 실패]';
/** plain object·배열·Map·Set·Date·RegExp가 아닌 객체(클래스 인스턴스)는 이름만 남긴다 */
export const classInstanceLabel = (name: string) => `[객체: ${name}]`;

/** prototype이 Object.prototype 또는 null인 객체 (클래스 인스턴스·Date·Map 등은 아님) */
function isPlainObject(value: object): boolean {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function constructorName(value: object): string {
  const name: unknown = (value.constructor as { name?: unknown } | undefined)?.name;
  return typeof name === 'string' && name !== '' ? name : 'Object';
}

/** 오류 요약 자체가 실패해도(이상한 getter·Proxy) 로그 호출은 던지지 않는다 */
function safeSummarize(error: Error): unknown {
  try {
    return summarizeErrorForLog(error);
  } catch {
    return { name: NESTED_UNREADABLE };
  }
}

/** 열거 가능한 자기 속성(문자열·심볼 키)을 getter를 부르지 않고 복사한다. inspect가 심볼 키도 출력하므로 함께 본다 */
function copyOwnProperties(source: object, target: Record<PropertyKey, unknown>, map: (item: unknown) => unknown): void {
  for (const key of Reflect.ownKeys(source)) {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (!descriptor?.enumerable) continue;
    target[key] = 'value' in descriptor ? map(descriptor.value) : NESTED_GETTER;
  }
}

/**
 * 로그 값 안의 `Error`를 `summarizeErrorForLog()` 요약으로 바꾼 사본을 돌려준다 (원본은 바꾸지 않음, **절대 던지지 않음**).
 * - 들어가는 대상: plain object·배열·Map(키·값)·Set. getter는 부르지 않고 `NESTED_GETTER`.
 * - Date·RegExp와 원시값·함수는 그대로.
 * - 그 밖의 객체(클래스 인스턴스·Buffer·URL·Promise 등)는 `[객체: 이름]`으로 바꾼다 — Nest는 plain object가 아닌 값을
 *   json 형식에서도 `util.inspect` 원문으로 넣으므로, 안의 Error·비공개 필드·접속 설정이 그대로 나갈 수 있다(QA B5 Y1).
 * - 순환 참조는 `NESTED_CIRCULAR`, `MAX_REDACT_DEPTH`보다 깊은 컨테이너는 통째로 `NESTED_TOO_DEEP`.
 * - 읽다가 예외가 나면(Proxy 트랩 등) 그 자리만 `NESTED_UNREADABLE`.
 */
export function redactNestedErrors(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  try {
    if (typeof value !== 'object' || value === null) {
      return value;
    }
    if (value instanceof Error) {
      return safeSummarize(value);
    }
    if (value instanceof Date || value instanceof RegExp) {
      return value;
    }
    const isArray = Array.isArray(value);
    const isMap = value instanceof Map;
    const isSet = value instanceof Set;
    if (!isArray && !isMap && !isSet && !isPlainObject(value)) {
      return classInstanceLabel(constructorName(value));
    }
    if (seen.has(value)) {
      return NESTED_CIRCULAR;
    }
    if (depth >= MAX_REDACT_DEPTH) {
      return NESTED_TOO_DEEP;
    }
    seen.add(value);
    try {
      const next = (item: unknown) => redactNestedErrors(item, depth + 1, seen);
      if (isMap) {
        return new Map([...value].map(([key, item]) => [next(key), next(item)]));
      }
      if (isSet) {
        return new Set([...value].map(next));
      }
      if (isArray) {
        // 배열은 원소 자리(빈 칸·getter 포함)만 본다
        return Array.from({ length: value.length }, (_, index) => {
          const descriptor = Object.getOwnPropertyDescriptor(value, index);
          if (descriptor === undefined) return undefined;
          return 'value' in descriptor ? next(descriptor.value) : NESTED_GETTER;
        });
      }
      const copy: Record<PropertyKey, unknown> = Object.getPrototypeOf(value) === null ? Object.create(null) : {};
      copyOwnProperties(value, copy, next);
      return copy;
    } finally {
      // 형제 위치에서 같은 객체를 다시 만나는 것은 순환이 아니다 → 경로를 벗어나면 지운다
      seen.delete(value);
    }
  } catch {
    return NESTED_UNREADABLE;
  }
}

/** 정리 과정 자체가 실패했을 때 남기는 고정 문구 (원문을 남기지 않는다) */
export const LOG_PREPARE_FAILED = '[로그 정리 실패]';

function requestIdParams(): Record<string, any> | undefined {
  const requestId = getRequestContext()?.requestId;
  return requestId === undefined ? undefined : { requestId };
}

/** 출력까지 실패하면 고정 문구 한 줄만 쓴다 (이것도 실패하면 조용히 버린다) */
function writeFallback(stream: 'stdout' | 'stderr' | undefined): void {
  try {
    process[stream ?? 'stdout'].write(`${LOG_PREPARE_FAILED}\n`);
  } catch {
    // 버린다
  }
}

/** plain object면 getter를 부르지 않는 얕은 사본, 아니면 그대로 (읽기 실패 시 `NESTED_UNREADABLE`) */
function shallowCopyWithoutGetters(value: unknown): unknown {
  try {
    if (typeof value !== 'object' || value === null || !isPlainObject(value)) {
      return value;
    }
    const copy: Record<PropertyKey, unknown> = {};
    copyOwnProperties(value, copy, (item) => item);
    return copy;
  } catch {
    return NESTED_UNREADABLE;
  }
}

/** 메시지·params·스택 정리 (agy B4 #2, QA B3-2·B5 Y1·Y2) */
function prepareForPrint(messages: unknown[], errorStack: unknown, params: Record<string, any> | undefined) {
  const errorSummaries: unknown[] = [];
  const safeMessages = messages.map((message) => {
    if (message instanceof Error) {
      const summary = safeSummarize(message) as { name: string };
      errorSummaries.push(summary);
      return `처리되지 않은 오류 (${summary.name})`;
    }
    return redactNestedErrors(message);
  });
  const safeParams: Record<string, any> = {};
  if (params !== undefined) {
    copyOwnProperties(params, safeParams, (item) => redactNestedErrors(item));
  }
  if (errorSummaries.length > 0) {
    const key = Object.hasOwn(safeParams, 'error') ? 'messageError' : 'error';
    safeParams[key] = errorSummaries.length === 1 ? errorSummaries[0] : errorSummaries;
  }
  const requestId = getRequestContext()?.requestId;
  const merged = requestId === undefined ? safeParams : { requestId, ...safeParams };
  return {
    messages: safeMessages,
    stack: sanitizeStack(errorStack),
    params: Object.keys(merged).length > 0 ? merged : undefined,
  };
}

/** 스택 문자열 인자(`logger.error(msg, stack)`)는 V8 프레임 줄만 남긴다 (첫 줄 등 메시지 부분 제거) */
function sanitizeStack(stack: unknown): unknown {
  if (typeof stack !== 'string') {
    return stack;
  }
  const frames = stack.split('\n').filter((line) => /^ {4}at \S/.test(line) && /:\d+:\d+\)?$|\((?:native|<anonymous>)\)$/.test(line));
  return frames.length > 0 ? frames.join('\n') : undefined;
}
