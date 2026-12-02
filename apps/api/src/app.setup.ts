/**
 * 앱 공통 구성 (0-5 계획 4.2·4.4). `main.ts`와 e2e(`test/support/test-app.ts`)가 같은 함수를 불러 운영과 같은 구성으로 테스트한다.
 * `NestFactory.create()` 직후, `init()`/`listen()` 전에 호출한다.
 *
 * 순서
 * 0. Zod 기본 오류 문구를 한국어로 (`configureZodLocale`)
 * 1. `app.use()` 미들웨어 — `init()` 때 등록되는 본문 파서보다 **앞**에서 실행된다:
 *    요청 컨텍스트(요청 ID·접근 로그) → `/api` no-store → **CORS**(옵션이 있을 때) → JSON 전용 검사
 *    - CORS는 요청 컨텍스트 **뒤**(사전 요청 응답에도 요청 ID), JSON 전용 검사 **앞**(그 400에도 CORS 헤더가 붙어
 *      브라우저가 본문을 읽을 수 있게, agy 2·QA B3-8). B4에서 CORS 설정을 옮기거나 보안 훅을 더할 때도 이 순서를 지킨다.
 * 2. `/api/v1` 전역 접두사(`/health` 제외, 00-common 2.1)
 * 3. 전역 예외 필터 · 검증 파이프 · 응답 직렬화 인터셉터
 * (B4에서 보안 헤더·CSRF·CORS 목록·throttler가 이 함수에 추가된다)
 * 4. `init()`은 `initApp()`으로 — 접두사 밖 404 처리기를 라우트 뒤에 붙인다
 */
import { type CorsOptions, type INestApplication, Logger, type LoggerService, StandardSchemaSerializerInterceptor } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';

import { AllExceptionsFilter, rootNotFoundHandler } from './common/errors/all-exceptions.filter.js';
import { jsonOnlyMiddleware } from './common/http/json-only.middleware.js';
import { noStoreMiddleware } from './common/http/no-store.middleware.js';
import { requestContextMiddleware } from './common/request-context/request-context.middleware.js';
import { AppValidationPipe } from './common/validation/validation.pipe.js';
import { configureZodLocale } from './common/validation/zod-locale.js';

export const API_PREFIX = 'api/v1';
/** 접두사 밖에 두는 경로 */
export const API_PREFIX_EXCLUDE = ['health'];

export interface ConfigureAppOptions {
  /** 접근 로그를 남길 로거 (기본: `new Logger('Access')` — `app.useLogger()`로 정한 앱 로거로 출력) */
  logger?: Pick<LoggerService, 'log'>;
  /** CORS 설정 (없으면 CORS를 켜지 않음). 출처 목록 검증은 B4 AppConfig */
  cors?: CorsOptions;
}

export function configureApp(app: INestApplication, options: ConfigureAppOptions = {}): INestApplication {
  // Zod 기본 오류 문구 한국어 (스키마가 문구를 지정하지 않은 경우, 사용자 결정 2026-12-02)
  configureZodLocale();
  app.use(requestContextMiddleware(options.logger ?? new Logger('Access')));
  app.use(noStoreMiddleware);
  if (options.cors) {
    app.enableCors(options.cors);
  }
  app.use(jsonOnlyMiddleware);

  app.setGlobalPrefix(API_PREFIX, { exclude: API_PREFIX_EXCLUDE });

  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
  app.useGlobalPipes(new AppValidationPipe());
  app.useGlobalInterceptors(new StandardSchemaSerializerInterceptor(app.get(Reflector)));
  return app;
}

/**
 * `init()` 뒤에 호출: 접두사 밖 없는 경로도 평면 404 형식으로 (Express 기본 HTML 404 대신).
 * `init()` 전에 등록하면 모든 라우트보다 앞에서 실행되므로 반드시 뒤에 등록한다.
 */
export async function initApp(app: INestApplication): Promise<INestApplication> {
  await app.init();
  app.use(rootNotFoundHandler);
  return app;
}
