/**
 * 앱 설정 — 환경변수를 기동 시 한 번 Zod로 검증해 `AppConfig`로 만든다 (0-5 계획 Q1: `@nestjs/config` 대신, 00-common 16장).
 *
 * - `.env` 로딩은 여기서 하지 않는다: `load-env.ts`(→ `db/env.ts` `loadLocalEnv`)가 먼저 읽어 둔 `process.env`를 해석만 한다.
 * - DB 접속 정보(`DATABASE_URL`·`MARIADB_*`·`DB_NAME`)는 `db/env.ts`가 맡는다(DBA 계약) — 여기서 다루지 않는다.
 * - 빈 문자열·공백만 있는 값은 미설정으로 보고 기본값을 쓴다(`db/env.ts`와 같은 규칙).
 * - 잘못된 값이면 `AppConfigError`로 기동을 멈춘다. **오류 메시지에 입력값을 넣지 않는다**(변수 이름과 규칙만, 15.3).
 */
import { z } from 'zod';

import type { LogFormat } from '../common/logging/app-logger.js';

export type Env = Record<string, string | undefined>;

export type NodeEnv = 'development' | 'test' | 'production';

export interface AppConfig {
  /** 대기 포트 (`PORT`, 기본 3000) */
  port: number;
  /**
   * CORS 허용 출처 = CSRF 신뢰 출처 (`CORS_ORIGINS`, 00-common 7.7·7.8). 정규화된 `scheme://host[:port]` 목록(중복 제거).
   * 기본(development·test만): 웹 5173·모바일 웹 5174. production에서는 비어 있으면 기동 실패(localhost를 신뢰하지 않도록)
   */
  corsOrigins: readonly string[];
  /** 로그 형식 (`LOG_FORMAT`, 기본 text, 00-common 15.2) */
  logFormat: LogFormat;
  /**
   * 실행 환경 (`NODE_ENV`, 기본 development). 지금은 검증과 `CORS_ORIGINS` 필수 판정에만 쓴다.
   * `AppConfig`의 DI 등록은 1-1에서 첫 소비자(JWT 비밀키 등)가 생길 때 한다(0-5 계획 편차 ④, 사용자 결정 2026-12-03)
   */
  nodeEnv: NodeEnv;
}

export const DEFAULT_PORT = 3000;
export const DEFAULT_CORS_ORIGINS: readonly string[] = ['http://localhost:5173', 'http://localhost:5174'];

/** 설정 검증 실패 한 건 — 변수 이름과 규칙 문구만 (값 없음) */
export interface AppConfigIssue {
  variable: string;
  message: string;
}

export class AppConfigError extends Error {
  override readonly name = 'AppConfigError';
  readonly issues: readonly AppConfigIssue[];

  constructor(issues: readonly AppConfigIssue[]) {
    super(
      `환경변수 설정이 올바르지 않습니다 (apps/api/.env.example 참고):\n${issues.map((issue) => `- ${issue.variable}: ${issue.message}`).join('\n')}`,
    );
    this.issues = issues;
  }
}

/** 빈 문자열·공백만 → undefined, 그 밖은 앞뒤 공백 제거 */
const blankToUndefined = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const PORT_MESSAGE = '1~65535 사이의 정수여야 해요';
export const ORIGIN_MESSAGE =
  '출처는 http(s)://호스트[:포트] 형식이어야 해요 (경로·쿼리·#·와일드카드·계정 정보(@) 불가, 포트 1~65535, 쉼표로 구분)';
const CORS_REQUIRED_IN_PRODUCTION_MESSAGE = 'NODE_ENV=production에서는 반드시 설정해야 해요 (기본값 localhost 출처를 쓰지 않음)';

/**
 * 출처 하나를 브라우저가 보내는 `Origin` 직렬화 형태로 정규화한다(소문자 스킴·호스트, 기본 포트 생략).
 * CORS(`cors` 패키지)는 문자열을 정확히 비교하므로 정규화해 두어야 대소문자·기본 포트 차이로 어긋나지 않는다.
 * 형식이 틀리면 null. 규칙은 Nest `enableCsrfProtection`의 신뢰 출처 검사보다 엄격하다:
 * 스킴은 http·https만, `@`(빈 계정 정보 `http://@host` 포함)와 포트 0은 거부한다(agy B4 #3).
 */
export function normalizeOrigin(value: string): string | null {
  if (!/^https?:\/\/[^/?#\\\s@]+$/i.test(value)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!url.host || url.username !== '' || url.password !== '' || url.host.includes('*') || url.port === '0') {
    return null;
  }
  return `${url.protocol}//${url.host}`;
}

/**
 * 출처 목록을 검증·정규화한다(중복 제거). 형식이 틀린 항목은 **원래 위치(1부터)** 를 `invalidPositions`로 돌려준다 — 값은 돌려주지 않는다.
 * `items`의 빈 항목(trim 후 '')은 건너뛰되 위치 번호는 그대로 센다(QA B4 Y2: `a,,b`에서 b는 3번째).
 * `loadAppConfig`(CORS_ORIGINS)와 `configureApp`(재검증, agy B4 #4)이 같이 쓴다.
 */
export function normalizeOriginList(items: readonly string[]): { origins: string[]; invalidPositions: number[] } {
  const origins: string[] = [];
  const invalidPositions: number[] = [];
  items.forEach((raw, index) => {
    const item = raw.trim();
    if (item === '') return;
    const origin = normalizeOrigin(item);
    if (origin === null) {
      invalidPositions.push(index + 1);
    } else if (!origins.includes(origin)) {
      origins.push(origin);
    }
  });
  return { origins, invalidPositions };
}

/**
 * `CORS_ORIGINS`: 쉼표 구분, 항목마다 trim, 빈 항목은 무시, 정규화 후 중복 제거.
 * 항목이 하나도 없으면 `undefined` — 기본값 적용(또는 production 기동 실패)은 `loadAppConfig`가 NODE_ENV를 보고 정한다.
 */
const CorsOriginsSchema = z
  .string()
  .optional()
  .transform((value, ctx): readonly string[] | undefined => {
    const { origins, invalidPositions } = normalizeOriginList((value ?? '').split(','));
    for (const position of invalidPositions) {
      // 입력값 대신 쉼표로 나눈 몇 번째 항목인지만 알린다
      ctx.addIssue({ code: 'custom', message: `${position}번째 항목: ${ORIGIN_MESSAGE}` });
    }
    return origins.length === 0 && invalidPositions.length === 0 ? undefined : origins;
  });

const AppEnvSchema = z.object({
  PORT: z.preprocess(
    blankToUndefined,
    z
      .string()
      // 자릿수를 먼저 막는다: 아주 큰 값이 안전 정수를 넘어 `.int()` 영문 기본 문구·중복 issue가 나지 않게(QA B4 Y1)
      .regex(/^[0-9]{1,5}$/, { error: PORT_MESSAGE })
      .transform(Number)
      .pipe(z.number().int({ error: PORT_MESSAGE }).min(1, { error: PORT_MESSAGE }).max(65_535, { error: PORT_MESSAGE }))
      .optional(),
  ),
  CORS_ORIGINS: z.preprocess(blankToUndefined, CorsOriginsSchema),
  LOG_FORMAT: z.preprocess(blankToUndefined, z.enum(['text', 'json'], { error: 'text 또는 json이어야 해요' }).optional()),
  NODE_ENV: z.preprocess(
    blankToUndefined,
    z.enum(['development', 'test', 'production'], { error: 'development, test, production 중 하나여야 해요' }).optional(),
  ),
});

/** 환경변수 → `AppConfig`. 잘못된 값이 있으면 모든 문제를 모아 `AppConfigError`를 던진다 */
export function loadAppConfig(env: Env = process.env): AppConfig {
  const result = AppEnvSchema.safeParse({
    PORT: env.PORT,
    CORS_ORIGINS: env.CORS_ORIGINS,
    LOG_FORMAT: env.LOG_FORMAT,
    NODE_ENV: env.NODE_ENV,
  });
  // issue의 message는 위 스키마가 정한 문구뿐이다(입력값 없음). 그 밖의 필드(input 등)는 옮기지 않는다
  const issues: AppConfigIssue[] = result.success
    ? []
    : result.error.issues.map((issue) => ({ variable: String(issue.path[0] ?? ''), message: issue.message }));

  // production에서 CORS_ORIGINS가 비면 localhost 기본값 대신 기동 실패 (agy B4 #1·QA W6).
  // 다른 변수가 틀려도 함께 알리도록 원본 값으로 판정한다(NODE_ENV는 trim, CORS_ORIGINS는 모든 항목이 빈 경우 = 미설정)
  const corsEmpty = (env.CORS_ORIGINS ?? '').split(',').every((item) => item.trim() === '');
  if (blankToUndefined(env.NODE_ENV) === 'production' && corsEmpty) {
    issues.push({ variable: 'CORS_ORIGINS', message: CORS_REQUIRED_IN_PRODUCTION_MESSAGE });
  }

  if (!result.success || issues.length > 0) {
    throw new AppConfigError(issues);
  }
  const data = result.data;
  return {
    port: data.PORT ?? DEFAULT_PORT,
    corsOrigins: data.CORS_ORIGINS ?? DEFAULT_CORS_ORIGINS,
    logFormat: data.LOG_FORMAT ?? 'text',
    nodeEnv: data.NODE_ENV ?? 'development',
  };
}
