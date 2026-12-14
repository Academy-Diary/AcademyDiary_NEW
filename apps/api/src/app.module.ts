import { type DynamicModule, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { APP_THROTTLER_OPTIONS } from './common/throttling/app-throttler.js';
import type { AppConfig } from './config/app-config.js';
import { AppConfigModule } from './config/app-config.module.js';
import { DbModule } from './db/db.module.js';

/**
 * 루트 모듈. 앱은 항상 `AppModule.forRoot(config)`로 만든다(설정 DI — `config/app-config.module.ts`).
 * 정적 메타데이터(아래 `@Module`)는 설정과 무관한 모듈·컨트롤러만 둔다 — 라우트 메타데이터 검사(`test/route-metadata.spec.ts`)가 클래스로 읽는다.
 */
@Module({
  // 요청 제한: 모듈(메모리 저장소)만 등록하고 전역 가드는 두지 않는다 — 경로별 AppThrottlerGuard (00-common 14장)
  // 인증: 전역 AuthGuard — `@Public()` 없는 경로는 모두 Bearer access 필요 (01-auth 4장)
  imports: [DbModule, ThrottlerModule.forRoot(APP_THROTTLER_OPTIONS), AuthModule],
  controllers: [AppController],
})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return { module: AppModule, imports: [AppConfigModule.forRoot(config)] };
  }
}
