/**
 * e2e용 앱 생성 — 운영과 같은 `configureApp()` + 테스트 전용 컨트롤러(운영 AppModule에는 넣지 않는다, 0-5 계획 4.5).
 */
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  type INestApplication,
  Param,
  Post,
  Query,
  SerializeOptions,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { CursorQuerySchema, IdParamSchema } from '@academy/shared';
import { AuthProduct } from '@academy/shared/domain';
import { sql } from 'drizzle-orm';
import type { App } from 'supertest/types.js';
import { z } from 'zod';

import { AppModule } from '../../src/app.module.js';
import { Public } from '../../src/auth/decorators/public.js';
import { configureApp, initApp } from '../../src/app.setup.js';
import { AppLogger, type LogFormat } from '../../src/common/logging/app-logger.js';
import { APP_THROTTLER, AppThrottlerGuard } from '../../src/common/throttling/app-throttler.js';
import { getRequestContext } from '../../src/common/request-context/request-context.js';
import type { AppConfig } from '../../src/config/app-config.js';
import type { Database } from '../../src/db/database.js';
import { InjectDb } from '../../src/db/db.module.js';
import { GuardTestController } from './guard-test.controller.js';

export const EchoBodySchema = z.object({
  name: z.string({ error: '이름을 입력해 주세요' }).trim().min(1, { error: '이름을 입력해 주세요' }),
  age: z.number({ error: '나이는 숫자로 입력해 주세요' }).int().min(1, { error: '나이는 1 이상이어야 해요' }),
  nickname: z.string().min(2, { error: '별명은 2자 이상이에요' }).optional(),
  tags: z.array(z.string()).max(2, { error: '태그는 2개까지예요' }).optional(),
  children: z.array(z.object({ name: z.string({ error: '자녀 이름을 입력해 주세요' }) })).optional(),
  code: z
    .string()
    .min(3, { error: '코드는 3자 이상이에요' })
    .regex(/^[A-Z]+$/, { error: '코드는 대문자만 써요' })
    .optional(),
});

const SerializedSchema = z.object({ id: z.number(), name: z.string() });

/** 1062 회귀용 임시 테이블 이름 (spec이 만들고 지운다) */
export const duplicateProbe = { table: '' };

/** 공통 기반(0-5) 검사용 — 인증과 무관하므로 공개 */
@Controller('__test')
@Public()
export class TestController {
  constructor(@InjectDb() private readonly db: Database) {}

  @Post('echo')
  echo(@Body({ schema: EchoBodySchema }) body: z.infer<typeof EchoBodySchema>) {
    // 본문 파싱(스트림 이벤트)을 지난 뒤에도 요청 컨텍스트가 유지되는지 확인용
    return { body, contextRequestId: getRequestContext()?.requestId ?? null };
  }

  @Post('no-body')
  noBody() {
    return { ok: true };
  }

  /** 요청 제한: 1분에 2회 (3번째부터 429) */
  @Get('throttled')
  @UseGuards(AppThrottlerGuard)
  @Throttle({ [APP_THROTTLER]: { limit: 2, ttl: 60_000 } })
  throttled() {
    return { ok: true };
  }

  /** 가드만 붙이고 수치를 지정하지 않은 경로 — 오류(500)로 드러나야 한다 */
  @Get('throttled-unconfigured')
  @UseGuards(AppThrottlerGuard)
  throttledUnconfigured() {
    return { ok: true };
  }

  @Get('items/:itemId')
  item(@Param('itemId', { schema: IdParamSchema }) itemId: number, @Query({ schema: CursorQuerySchema }) query: unknown) {
    return { itemId, query };
  }

  @Get('serialize')
  @SerializeOptions({ schema: SerializedSchema })
  serialize() {
    return { id: 1, name: '김다온', passwordHash: 'should-not-leak' };
  }

  @Get('serialize-bad')
  @SerializeOptions({ schema: SerializedSchema })
  serializeBad() {
    return { id: 'not-a-number', name: '김다온' };
  }

  @Post('duplicate')
  async duplicate(@Body({ schema: z.object({ email: z.string() }) }) body: { email: string }) {
    // 처리하지 않은 1062 — 전역 필터가 500으로 바꾸고 로그에 값이 없어야 한다
    await this.db.execute(sql`INSERT INTO ${sql.identifier(duplicateProbe.table)} (email) VALUES (${body.email})`);
    await this.db.execute(sql`INSERT INTO ${sql.identifier(duplicateProbe.table)} (email) VALUES (${body.email})`);
    return { ok: true };
  }

  @Get('statement-timeout')
  async statementTimeout() {
    // 세션 상한(10초)을 기다리지 않도록 이 문장만 0.2초로 줄여 1969를 만든다
    await this.db.execute(sql`SET STATEMENT max_statement_time = 0.2 FOR SELECT SLEEP(2)`);
    return { ok: true };
  }

  @Get('throw/:kind')
  throwError(@Param('kind', { schema: z.string() }) kind: string) {
    switch (kind) {
      case 'queue':
        throw new Error('Queue limit reached.');
      case 'pool-closed':
        throw new Error('Pool is closed.');
      case 'csrf':
        throw new ForbiddenException('Cross-origin request detected from Sec-Fetch-Site header');
      case 'forbidden':
        throw new ForbiddenException('no');
      default:
        throw new Error('secret-in-message 010-1234-5678');
    }
  }
}

/** e2e CORS 허용 출처 = CSRF 신뢰 출처 (AppConfig 기본값의 웹 출처) */
export const TEST_CORS_ORIGIN = 'http://localhost:5173';

/** 테스트 전용 JWT 비밀키 (운영 값 아님, 32바이트 이상) */
export const TEST_JWT_ACCESS_SECRET = 'test-only-jwt-access-secret-0123456789abcdef';

type ConfigOverrides = Partial<Omit<AppConfig, 'auth'>> & { auth?: Partial<AppConfig['auth']> };

/** e2e 기본 설정 (환경변수를 읽지 않는다). 필요한 항목만 덮어쓴다 */
export function testAppConfig(overrides: ConfigOverrides = {}): AppConfig {
  const { auth, ...rest } = overrides;
  return {
    port: 0,
    corsOrigins: [TEST_CORS_ORIGIN],
    logFormat: 'json',
    nodeEnv: 'test',
    trustProxy: false,
    ...rest,
    auth: {
      jwtAccessSecret: TEST_JWT_ACCESS_SECRET,
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: { [AuthProduct.WEB]: 604_800, [AuthProduct.MOBILE]: 5_184_000 },
      cookieSecure: true,
      ...auth,
    },
  };
}

export interface TestAppOptions {
  logFormat?: LogFormat;
  /** 설정 덮어쓰기 (운영 `main.ts`처럼 같은 값이 AppConfig DI와 `configureApp`에 같이 들어간다) */
  config?: ConfigOverrides;
}

export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication<App>> {
  const config = testAppConfig(options.config);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)], controllers: [TestController, GuardTestController] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({ logger: new AppLogger(options.logFormat ?? 'json') });
  configureApp(app, { corsOrigins: config.corsOrigins, trustProxy: config.trustProxy });
  await initApp(app);
  return app;
}

/** stdout·stderr에 쓰인 내용을 모은다 (로그 검사용). `restore()`로 되돌린다 */
export function captureOutput() {
  const chunks: string[] = [];
  const out = process.stdout.write.bind(process.stdout);
  const err = process.stderr.write.bind(process.stderr);
  const collect =
    (original: typeof process.stdout.write) =>
    (chunk: unknown, ...rest: unknown[]): boolean => {
      chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8'));
      return (original as (...args: unknown[]) => boolean)(chunk, ...rest);
    };
  process.stdout.write = collect(out) as typeof process.stdout.write;
  process.stderr.write = collect(err) as typeof process.stderr.write;
  return {
    text: () => chunks.join(''),
    clear: () => void chunks.splice(0),
    restore: () => {
      process.stdout.write = out;
      process.stderr.write = err;
    },
  };
}
