/**
 * 앱 로거 — Nest 내장 `ConsoleLogger` 확장 (00-common 15.2, 새 의존성 없음).
 * - 요청 처리 중 남기는 모든 줄에 요청 ID(`requestId`)를 붙인다(AsyncLocalStorage).
 * - `LOG_FORMAT=json`이면 JSON 한 줄 형식(`json: true`), 그 밖은 사람이 읽는 형식.
 * - 로그에 넣는 값의 규칙(비밀값·본문·쿼리·DB 파라미터 금지)은 호출하는 쪽 책임이다.
 * - 방어선(QA B3-2): 로거가 `Error`를 직접 받으면(Nest 내부 `this.logger.error(err)` — 스트리밍 응답 도중 오류·수명주기 훅 등)
 *   메시지·스택 원문 대신 `summarizeErrorForLog()` 요약을 `params.error`로 남기고, 메시지는 오류 이름으로 바꾼다.
 *   params의 최상위 값이 `Error`여도 같은 요약으로 바꾼다. 스택 문자열 인자는 V8 프레임 줄만 남긴다.
 */
import { ConsoleLogger, type LogLevel } from '@nestjs/common';

import { getRequestContext } from '../request-context/request-context.js';
import { summarizeErrorForLog } from './sanitize-error.js';

export type LogFormat = 'text' | 'json';

/** 환경변수 `LOG_FORMAT` 해석 (`json`만 JSON, 빈 값·그 밖은 text). 기동 시 검증은 B4 AppConfig */
export function resolveLogFormat(value: string | undefined): LogFormat {
  return value?.trim() === 'json' ? 'json' : 'text';
}

export class AppLogger extends ConsoleLogger {
  constructor(format: LogFormat = 'text') {
    super({ json: format === 'json', colors: format === 'json' ? false : undefined });
  }

  protected override printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
    params?: Record<string, any>,
  ): void {
    const safeParams: Record<string, any> = {};
    const errorSummaries: unknown[] = [];
    const safeMessages = messages.map((message) => {
      if (message instanceof Error) {
        const summary = summarizeErrorForLog(message);
        errorSummaries.push(summary);
        return `처리되지 않은 오류 (${summary.name})`;
      }
      return message;
    });
    if (errorSummaries.length > 0) {
      safeParams.error = errorSummaries.length === 1 ? errorSummaries[0] : errorSummaries;
    }
    for (const [key, value] of Object.entries(params ?? {})) {
      safeParams[key] = value instanceof Error ? summarizeErrorForLog(value) : value;
    }
    const requestId = getRequestContext()?.requestId;
    const merged = requestId === undefined ? safeParams : { requestId, ...safeParams };
    const finalParams = Object.keys(merged).length > 0 ? merged : undefined;
    super.printMessages(safeMessages, context, logLevel, writeStreamType, sanitizeStack(errorStack), finalParams);
  }

  /** text 형식에서 `error(msg, stack)`의 스택을 따로 출력하는 경로도 같은 정리를 거친다 */
  protected override printStackTrace(stack: string): void {
    const safe = sanitizeStack(stack);
    if (typeof safe === 'string') {
      super.printStackTrace(safe);
    }
  }
}

/** 스택 문자열 인자(`logger.error(msg, stack)`)는 V8 프레임 줄만 남긴다 (첫 줄 등 메시지 부분 제거) */
function sanitizeStack(stack: unknown): unknown {
  if (typeof stack !== 'string') {
    return stack;
  }
  const frames = stack.split('\n').filter((line) => /^ {4}at \S/.test(line) && /:\d+:\d+\)?$|\((?:native|<anonymous>)\)$/.test(line));
  return frames.length > 0 ? frames.join('\n') : undefined;
}
