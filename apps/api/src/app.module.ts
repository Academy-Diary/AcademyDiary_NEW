import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { AppController } from './app.controller.js';
import { APP_THROTTLER_OPTIONS } from './common/throttling/app-throttler.js';
import { DbModule } from './db/db.module.js';

@Module({
  // 요청 제한: 모듈(메모리 저장소)만 등록하고 전역 가드는 두지 않는다 — 경로별 AppThrottlerGuard (00-common 14장)
  imports: [DbModule, ThrottlerModule.forRoot(APP_THROTTLER_OPTIONS)],
  controllers: [AppController],
})
export class AppModule {}
