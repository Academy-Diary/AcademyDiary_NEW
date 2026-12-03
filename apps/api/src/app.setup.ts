/**
 * 앱 공통 구성 (0-5 계획 4.2·4.4). `main.ts`와 e2e(`test/support/test-app.ts`)가 같은 함수를 불러 운영과 같은 구성으로 테스트한다.
 * `NestFactory.create()` 직후, `init()`/`listen()` 전에 호출한다.
 *
 * 순서
 * 0. Zod 기본 오류 문구를 한국어로 (`configureZodLocale`)
 * 1. 요청 단계 미들웨어 — 모두 `init()` 때 등록되는 본문 파서보다 **앞**에서 실행된다:
 *    (그 전에 Express `trust proxy` 설정 — throttler·로그인 실패 카운터가 같은 `req.ip`를 보게, 01-auth 6.3)
 *    요청 컨텍스트(요청 ID·접근 로그) → `/api` no-store → **보안 훅**(보안 헤더 → CSRF 검사) → **CORS** → JSON 전용 검사
 *    - 요청 컨텍스트가 맨 앞: CSRF 거부·CORS 사전 요청·JSON 전용 400·404에도 `X-Request-Id`가 붙는다.
 *    - 보안 훅(`useSecurityHeaders`·`enableCsrfProtection`은 Nest가 한 훅으로 묶어 **처음 호출한 위치**에 `app.use()`로 등록)이
 *      CORS 앞: 사전 요청(OPTIONS) 응답에도 보안 헤더가 붙는다. CSRF 거부(403)에 CORS 헤더가 없어도 되는 이유 —
 *      CSRF 신뢰 목록과 CORS 허용 목록이 같으므로, 거부되는 출처는 어차피 CORS 허용 출처가 아니다.
 *    - CORS가 JSON 전용 검사 앞(agy 2·QA B3-8): 그 400에도 CORS 헤더가 붙어 브라우저가 본문을 읽을 수 있다.
 *    - CSRF 검사가 JSON 전용 검사 앞: 다른 출처의 폼 위조 요청은 400이 아니라 403 `CSRF_REJECTED`.
 * 2. `/api/v1` 전역 접두사(`/health` 제외, 00-common 2.1)
 * 3. 전역 예외 필터 · 검증 파이프 · 응답 직렬화 인터셉터
 * 4. `init()`은 `initApp()`으로 — 접두사 밖 404 처리기를 라우트 뒤에 붙인다
 * (요청 제한은 전역이 아니라 경로별 `AppThrottlerGuard` — `common/throttling/app-throttler.ts`)
 */
import { type CorsOptions, type INestApplication, Logger, type LoggerService, StandardSchemaSerializerInterceptor } from '@nestjs/common';
import { HttpAdapterHost, Reflector } from '@nestjs/core';

import { AllExceptionsFilter, rootNotFoundHandler } from './common/errors/all-exceptions.filter.js';
import { jsonOnlyMiddleware } from './common/http/json-only.middleware.js';
import { noStoreMiddleware } from './common/http/no-store.middleware.js';
import { requestContextMiddleware } from './common/request-context/request-context.middleware.js';
import { AppValidationPipe } from './common/validation/validation.pipe.js';
import { configureZodLocale } from './common/validation/zod-locale.js';
import { isValidTrustProxy, normalizeOriginList, ORIGIN_MESSAGE, TRUST_PROXY_MESSAGE, type TrustProxy } from './config/app-config.js';

export const API_PREFIX = 'api/v1';
/** 접두사 밖에 두는 경로 */
export const API_PREFIX_EXCLUDE = ['health'];

/** CORS 허용 요청 헤더 (00-common 7.8) */
export const CORS_ALLOWED_HEADERS: readonly string[] = ['Authorization', 'Content-Type', 'Idempotency-Key'];
/** CORS 노출 응답 헤더 (00-common 7.8) — 프론트가 요청 ID·재시도 시각을 읽을 수 있게 */
export const CORS_EXPOSED_HEADERS: readonly string[] = ['X-Request-Id', 'Retry-After'];

export interface ConfigureAppOptions {
  /** 접근 로그를 남길 로거 (기본: `new Logger('Access')` — `app.useLogger()`로 정한 앱 로거로 출력) */
  logger?: Pick<LoggerService, 'log'>;
  /**
   * CORS 허용 출처 = CSRF 신뢰 출처 (00-common 7.7·7.8 — 같은 목록). `AppConfig.corsOrigins`(정규화·검증된 정확한 출처)를 넘긴다.
   * `configureApp`이 다시 검증·정규화(중복 제거)해 CORS·CSRF에 같은 목록을 넘긴다 — 형식이 틀리면 오류(값 없이 위치만).
   */
  corsOrigins: readonly string[];
  /**
   * Express `trust proxy` (01-auth 6.3). `AppConfig.trustProxy`를 넘긴다. `configureApp`이 다시 검사한다 — `true` 등 틀린 값이면 오류(값 없음).
   * 개발 `loopback`: Vite 프록시(`xfwd: true`)가 덧붙인 `X-Forwarded-For` 오른쪽 끝(실제 주소)이 `req.ip`가 된다.
   */
  trustProxy: TrustProxy;
}

/** CORS 설정 (00-common 7.8): 정확한 출처 목록(와일드카드·출처 반사 없음), 쿠키 허용, 허용·노출 헤더 */
export function buildCorsOptions(origins: readonly string[]): CorsOptions {
  return {
    origin: [...origins],
    credentials: true,
    allowedHeaders: [...CORS_ALLOWED_HEADERS],
    exposedHeaders: [...CORS_EXPOSED_HEADERS],
  };
}

/**
 * `configureApp`에 넘어온 출처 목록을 재검증·정규화한다(agy B4 #4). `loadAppConfig`를 거치지 않은 진입점(테스트 등)이
 * 정규화 안 된 값을 넘기면 CSRF(Nest가 자체 정규화)와 CORS(정확 비교)가 어긋날 수 있어서다. 오류 메시지에 값은 넣지 않는다.
 */
export function resolveCorsOrigins(origins: readonly string[]): string[] {
  const { origins: normalized, invalidPositions } = normalizeOriginList(origins);
  if (invalidPositions.length > 0) {
    throw new Error(`corsOrigins ${invalidPositions.map((position) => `${position}번째`).join(', ')} 항목: ${ORIGIN_MESSAGE}`);
  }
  return normalized;
}

/** `configureApp`에 넘어온 `trust proxy` 값을 다시 검사해 Express 설정 값으로 바꾼다. 오류 메시지에 값은 넣지 않는다 */
export function resolveTrustProxy(value: TrustProxy): false | string | number | string[] {
  if (!isValidTrustProxy(value)) {
    throw new Error(`trustProxy: ${TRUST_PROXY_MESSAGE}`);
  }
  return typeof value === 'object' ? [...value] : value;
}

export function configureApp(app: INestApplication, options: ConfigureAppOptions): INestApplication {
  const corsOrigins = resolveCorsOrigins(options.corsOrigins);
  const trustProxy = resolveTrustProxy(options.trustProxy);
  // Express는 요청마다 이 설정으로 `req.ip`를 계산한다(앱 설정 값 — 등록 순서와 무관). 검사가 끝난 뒤 맨 앞에서 한 번
  (app.getHttpAdapter().getInstance() as { set(name: string, value: unknown): unknown }).set('trust proxy', trustProxy);
  // Zod 기본 오류 문구 한국어 (스키마가 문구를 지정하지 않은 경우, 사용자 결정 2026-12-02)
  configureZodLocale();
  app.use(requestContextMiddleware(options.logger ?? new Logger('Access')));
  app.use(noStoreMiddleware);
  // 보안 헤더(helmet 8 기본값, X-Powered-By 제거 — 00-common 7.9) + CSRF(Fetch Metadata — 7.7). 두 기능은 한 훅이며 이 위치에 등록된다
  app.useSecurityHeaders();
  app.enableCsrfProtection({ trustedOrigins: [...corsOrigins] });
  app.enableCors(buildCorsOptions(corsOrigins));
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
