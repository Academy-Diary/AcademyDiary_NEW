/**
 * 앱 설정 — 환경변수를 기동 시 한 번 Zod로 검증해 `AppConfig`로 만든다 (0-5 계획 Q1: `@nestjs/config` 대신, 00-common 16장).
 *
 * - `.env` 로딩은 여기서 하지 않는다: `load-env.ts`(→ `db/env.ts` `loadLocalEnv`)가 먼저 읽어 둔 `process.env`를 해석만 한다.
 * - DB 접속 정보(`DATABASE_URL`·`MARIADB_*`·`DB_NAME`)는 `db/env.ts`가 맡는다(DBA 계약) — 여기서 다루지 않는다.
 * - 빈 문자열·공백만 있는 값은 미설정으로 보고 기본값을 쓴다(`db/env.ts`와 같은 규칙).
 * - 잘못된 값이면 `AppConfigError`로 기동을 멈춘다. **오류 메시지에 입력값을 넣지 않는다**(변수 이름과 규칙만, 15.3).
 */
import { isIP } from 'node:net';

import { AuthProduct } from '@academy/shared/domain';
import { z } from 'zod';

import type { LogFormat } from '../common/logging/app-logger.js';

export type Env = Record<string, string | undefined>;

export type NodeEnv = 'development' | 'test' | 'production';

/**
 * Express `trust proxy` 값 (01-auth 6.3, ☑️Q7·Q8). `true`(모든 프록시 신뢰)는 둘 수 없다 — 누구나 `X-Forwarded-For`로 IP 제한을 피할 수 있어서.
 * - `false`: 접속 주소 그대로(기본) · `'loopback'`: 개발(Vite 프록시 `xfwd`) · 숫자: 앞단 프록시 홉 수(1~5) · 배열: 신뢰할 프록시 IP·CIDR
 */
export type TrustProxy = false | 'loopback' | number | readonly string[];

/** 인증 설정 (01-auth 8장) */
export interface AuthConfig {
  /** access 토큰 HS256 비밀키 (`JWT_ACCESS_SECRET`, 필수, UTF-8 32바이트 이상). **로그·오류에 넣지 않는다** */
  jwtAccessSecret: string;
  /** access 토큰 수명 초 (`ACCESS_TOKEN_TTL_SECONDS`, 기본 900) */
  accessTokenTtlSeconds: number;
  /** 제품별 refresh 수명 초 (`REFRESH_TOKEN_TTL_WEB_SECONDS` 기본 7일 · `REFRESH_TOKEN_TTL_APP_SECONDS` 기본 60일) */
  refreshTokenTtlSeconds: Readonly<Record<AuthProduct, number>>;
  /** refresh 쿠키 `Secure` 속성 (`AUTH_COOKIE_SECURE`, 기본 true, production에서 false 불가) */
  cookieSecure: boolean;
}

/**
 * 앱 설정. **클래스 = DI 주입 토큰**(`AppConfigModule.forRoot(config)`, 01-auth 8장)이고, 값은 `loadAppConfig()`가 만든 plain object다.
 * 필드만 있는 추상 클래스라 같은 모양의 객체를 그대로 대입할 수 있다. 주입: `constructor(@Inject(AppConfig) private readonly config: AppConfig)`
 */
export abstract class AppConfig {
  /** 대기 포트 (`PORT`, 기본 3000) */
  declare readonly port: number;
  /**
   * CORS 허용 출처 = CSRF 신뢰 출처 (`CORS_ORIGINS`, 00-common 7.7·7.8). 정규화된 `scheme://host[:port]` 목록(중복 제거).
   * 기본(development·test만): 웹 5173·모바일 웹 5174. production에서는 비어 있으면 기동 실패(localhost를 신뢰하지 않도록)
   */
  declare readonly corsOrigins: readonly string[];
  /** 로그 형식 (`LOG_FORMAT`, 기본 text, 00-common 15.2) */
  declare readonly logFormat: LogFormat;
  /**
   * 실행 환경 (`NODE_ENV`, 기본 development). production이면 `CORS_ORIGINS` 필수·`AUTH_COOKIE_SECURE=false` 거부
   */
  declare readonly nodeEnv: NodeEnv;
  /** `trust proxy` (`TRUST_PROXY`, 기본 false) — throttler·로그인 실패 카운터의 IP(`req.ip`)가 이 값을 따른다 */
  declare readonly trustProxy: TrustProxy;
  declare readonly auth: Readonly<AuthConfig>;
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

/** 정수 초 범위 (`*_TTL_SECONDS`). 자릿수를 먼저 막아 영문 기본 문구·중복 issue가 나지 않게 (PORT와 같은 방식) */
function secondsSchema(min: number, max: number) {
  const message = `${min}~${max} 사이의 정수(초)여야 해요`;
  return z
    .string()
    .regex(/^[0-9]{1,10}$/, { error: message })
    .transform(Number)
    .pipe(z.number().int({ error: message }).min(min, { error: message }).max(max, { error: message }))
    .optional();
}

export const ACCESS_TOKEN_TTL_LIMITS = { min: 60, max: 3_600, default: 900 } as const;
export const REFRESH_TOKEN_TTL_LIMITS = { min: 3_600, max: 7_776_000 } as const;
export const DEFAULT_REFRESH_TOKEN_TTL_SECONDS: Readonly<Record<AuthProduct, number>> = {
  [AuthProduct.WEB]: 604_800, // 7일
  [AuthProduct.MOBILE]: 5_184_000, // 60일
};
/** `JWT_ACCESS_SECRET` 최소 길이 (UTF-8 바이트) — HS256 키는 해시 출력(32바이트) 이상 */
export const JWT_ACCESS_SECRET_MIN_BYTES = 32;

const JWT_SECRET_MESSAGE = `필수예요. ${JWT_ACCESS_SECRET_MIN_BYTES}바이트 이상의 임의 문자열을 넣어 주세요 (생성: openssl rand -base64 48)`;
const COOKIE_SECURE_IN_PRODUCTION_MESSAGE = 'NODE_ENV=production에서는 false로 둘 수 없어요 (refresh 쿠키가 http로 전송됨)';

/** 신뢰 프록시 홉 수 상한 (`TRUST_PROXY=1`~`5`) */
export const TRUST_PROXY_MAX_HOPS = 5;
/**
 * CIDR 접두사 길이 하한 (사용자 결정 S-1 = A, 2026-12-03 — 01-auth 6.3). 이보다 넓은 대역은 거부한다:
 * `/1` 두 개(`0.0.0.0/1,128.0.0.0/1`)처럼 넓은 대역을 합쳐 `true`(모두 신뢰)와 같은 설정을 만들 수 없게(QA Y-1). 실제 프록시 대역은 사설 `/8`·`/12`·`/16`
 */
export const TRUST_PROXY_MIN_PREFIX = { 4: 8, 6: 16 } as const;
export const TRUST_PROXY_MESSAGE = `false, loopback, 홉 수(1~${TRUST_PROXY_MAX_HOPS}), 또는 쉼표로 구분한 IP·CIDR 목록이어야 해요 (CIDR은 IPv4 /${TRUST_PROXY_MIN_PREFIX[4]}·IPv6 /${TRUST_PROXY_MIN_PREFIX[6]}보다 좁게. true·0.0.0.0/0처럼 모두 신뢰하는 값은 쓸 수 없음)`;

/**
 * 신뢰 프록시 주소 1개: IPv4·IPv6 주소, 또는 `주소/접두사 길이`(IPv4 8~32, IPv6 16~128).
 * 넓은 대역(접두사 하한 미만 — `/0`은 `true`와 같음)·넷마스크 표기·IPv6 영역(`%eth0`)·이름(`loopback` 등)은 받지 않는다.
 * Express(proxy-addr)는 틀린 값을 **값이 든 메시지**로 던지므로 여기서 먼저 걸러 낸다.
 */
export function isTrustedProxyAddress(value: string): boolean {
  const match = /^([0-9A-Fa-f.:]+)(?:\/([0-9]{1,3}))?$/.exec(value);
  if (!match) return false;
  const version = isIP(match[1]!);
  if (version === 0) return false;
  if (match[2] === undefined) return true;
  const prefix = Number(match[2]);
  return !/^0[0-9]/.test(match[2]) && prefix >= TRUST_PROXY_MIN_PREFIX[version as 4 | 6] && prefix <= (version === 4 ? 32 : 128);
}

/**
 * `TrustProxy` 값 검사 — `TRUST_PROXY` 해석 결과와 `configureApp`에 직접 넘어온 값(테스트 등)에 같이 쓴다.
 * `true`·0·범위 밖 홉 수·빈 배열·틀린 주소는 false.
 */
export function isValidTrustProxy(value: unknown): value is TrustProxy {
  if (value === false || value === 'loopback') return true;
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 && value <= TRUST_PROXY_MAX_HOPS;
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && isTrustedProxyAddress(item));
}

/** `TRUST_PROXY` 문자열 → `TrustProxy`. 형식이 틀리면 null (값은 오류에 넣지 않는다) */
export function parseTrustProxy(value: string): TrustProxy | null {
  if (value === 'false') return false;
  if (value === 'loopback') return 'loopback';
  if (/^[0-9]+$/.test(value)) {
    const hops = Number(value);
    return /^[1-9]$/.test(value) && isValidTrustProxy(hops) ? hops : null;
  }
  const items = value.split(',').map((item) => item.trim());
  return isValidTrustProxy(items) ? items : null;
}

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
  // 비밀키: 값이 오류 메시지에 들어가지 않도록 문구를 고정한다(검사는 길이만)
  JWT_ACCESS_SECRET: z.preprocess(
    blankToUndefined,
    z
      .string({ error: JWT_SECRET_MESSAGE })
      .refine((value) => Buffer.byteLength(value, 'utf8') >= JWT_ACCESS_SECRET_MIN_BYTES, { error: JWT_SECRET_MESSAGE }),
  ),
  ACCESS_TOKEN_TTL_SECONDS: z.preprocess(blankToUndefined, secondsSchema(ACCESS_TOKEN_TTL_LIMITS.min, ACCESS_TOKEN_TTL_LIMITS.max)),
  REFRESH_TOKEN_TTL_WEB_SECONDS: z.preprocess(blankToUndefined, secondsSchema(REFRESH_TOKEN_TTL_LIMITS.min, REFRESH_TOKEN_TTL_LIMITS.max)),
  REFRESH_TOKEN_TTL_APP_SECONDS: z.preprocess(blankToUndefined, secondsSchema(REFRESH_TOKEN_TTL_LIMITS.min, REFRESH_TOKEN_TTL_LIMITS.max)),
  // 소문자 true·false만 (LOG_FORMAT과 같은 규칙)
  AUTH_COOKIE_SECURE: z.preprocess(
    blankToUndefined,
    z
      .enum(['true', 'false'], { error: 'true 또는 false여야 해요' })
      .transform((value) => value === 'true')
      .optional(),
  ),
  TRUST_PROXY: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((value, ctx): TrustProxy => {
        const parsed = parseTrustProxy(value);
        if (parsed === null) {
          ctx.addIssue({ code: 'custom', message: TRUST_PROXY_MESSAGE });
          return z.NEVER;
        }
        return parsed;
      })
      .optional(),
  ),
});

/** 환경변수 → `AppConfig`. 잘못된 값이 있으면 모든 문제를 모아 `AppConfigError`를 던진다 */
export function loadAppConfig(env: Env = process.env): AppConfig {
  const result = AppEnvSchema.safeParse({
    PORT: env.PORT,
    CORS_ORIGINS: env.CORS_ORIGINS,
    LOG_FORMAT: env.LOG_FORMAT,
    NODE_ENV: env.NODE_ENV,
    JWT_ACCESS_SECRET: env.JWT_ACCESS_SECRET,
    ACCESS_TOKEN_TTL_SECONDS: env.ACCESS_TOKEN_TTL_SECONDS,
    REFRESH_TOKEN_TTL_WEB_SECONDS: env.REFRESH_TOKEN_TTL_WEB_SECONDS,
    REFRESH_TOKEN_TTL_APP_SECONDS: env.REFRESH_TOKEN_TTL_APP_SECONDS,
    AUTH_COOKIE_SECURE: env.AUTH_COOKIE_SECURE,
    TRUST_PROXY: env.TRUST_PROXY,
  });
  // issue의 message는 위 스키마가 정한 문구뿐이다(입력값 없음). 그 밖의 필드(input 등)는 옮기지 않는다
  const issues: AppConfigIssue[] = result.success
    ? []
    : result.error.issues.map((issue) => ({ variable: String(issue.path[0] ?? ''), message: issue.message }));

  // production에서 CORS_ORIGINS가 비면 localhost 기본값 대신 기동 실패 (agy B4 #1·QA W6).
  // 다른 변수가 틀려도 함께 알리도록 원본 값으로 판정한다(NODE_ENV는 trim, CORS_ORIGINS는 모든 항목이 빈 경우 = 미설정)
  const corsEmpty = (env.CORS_ORIGINS ?? '').split(',').every((item) => item.trim() === '');
  const production = blankToUndefined(env.NODE_ENV) === 'production';
  if (production && corsEmpty) {
    issues.push({ variable: 'CORS_ORIGINS', message: CORS_REQUIRED_IN_PRODUCTION_MESSAGE });
  }
  // production에서 refresh 쿠키 Secure 끄기 금지 (00-common 16장). 다른 변수 오류와 함께 알리도록 원본 값으로 판정
  if (production && blankToUndefined(env.AUTH_COOKIE_SECURE) === 'false') {
    issues.push({ variable: 'AUTH_COOKIE_SECURE', message: COOKIE_SECURE_IN_PRODUCTION_MESSAGE });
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
    trustProxy: data.TRUST_PROXY ?? false,
    auth: {
      jwtAccessSecret: data.JWT_ACCESS_SECRET,
      accessTokenTtlSeconds: data.ACCESS_TOKEN_TTL_SECONDS ?? ACCESS_TOKEN_TTL_LIMITS.default,
      refreshTokenTtlSeconds: {
        [AuthProduct.WEB]: data.REFRESH_TOKEN_TTL_WEB_SECONDS ?? DEFAULT_REFRESH_TOKEN_TTL_SECONDS.WEB,
        [AuthProduct.MOBILE]: data.REFRESH_TOKEN_TTL_APP_SECONDS ?? DEFAULT_REFRESH_TOKEN_TTL_SECONDS.MOBILE,
      },
      cookieSecure: data.AUTH_COOKIE_SECURE ?? true,
    },
  };
}
