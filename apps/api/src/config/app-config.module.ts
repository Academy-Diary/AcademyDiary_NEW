/**
 * `AppConfig` 전역 DI 등록 (01-auth 8장, 0-5 계획 편차 ④ — 1-1 첫 소비자 때 등록).
 * 설정은 `main.ts`가 `loadAppConfig()`로 **한 번** 만들어 `AppModule.forRoot(config)`와 `configureApp()`에 같이 넘긴다.
 * 모듈 안에서 환경변수를 다시 읽지 않는다 — e2e는 `createTestApp({ config })`로 테스트 값을 넣는다.
 *
 * 주입: `constructor(@Inject(AppConfig) private readonly config: AppConfig)`
 * (Vitest 변환은 데코레이터 메타데이터를 내지 않을 수 있으므로 `@Inject(AppConfig)`를 명시한다)
 */
import { type DynamicModule, Global, Module } from '@nestjs/common';

import { AppConfig } from './app-config.js';

/** 주입된 설정을 실행 중에 바꾸지 못하게 (중첩 객체·배열까지). 넘겨받은 원본은 건드리지 않도록 복사본을 얼린다 */
function frozenCopy<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  const copy: Record<string, unknown> | unknown[] = Array.isArray(value) ? [...value] : { ...(value as Record<string, unknown>) };
  for (const key of Object.keys(copy)) {
    (copy as Record<string, unknown>)[key] = frozenCopy((copy as Record<string, unknown>)[key]);
  }
  return Object.freeze(copy) as T;
}

@Global()
@Module({})
export class AppConfigModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppConfigModule,
      providers: [{ provide: AppConfig, useValue: frozenCopy(config) }],
      exports: [AppConfig],
    };
  }
}
