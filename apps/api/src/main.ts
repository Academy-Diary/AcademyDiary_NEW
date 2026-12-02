// 반드시 첫 import: 다른 모듈이 평가되기 전에 로컬 .env를 읽는다 (load-env.ts 설명, QA N5)
import './load-env.js';

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp, initApp } from './app.setup.js';
import { AppLogger, resolveLogFormat } from './common/logging/app-logger.js';

async function bootstrap() {
  // DB 접속 확인(SELECT 1)에 실패하면 여기서 앱 생성이 실패하고 프로세스가 종료된다 (DbModule)
  const app = await NestFactory.create(AppModule, { logger: new AppLogger(resolveLogFormat(process.env.LOG_FORMAT)) });
  // 요청 ID·접근 로그·no-store·CORS·JSON 전용 검사·/api/v1 접두사·예외 필터·검증 파이프·응답 직렬화 (B3)
  // CORS는 configureApp 안에서 요청 컨텍스트 뒤·JSON 전용 검사 앞에 등록된다 (출처 목록 검증은 B4 AppConfig)
  configureApp(app, {
    cors: {
      origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174').split(','),
      credentials: true,
    },
  });
  // SIGTERM 등에서 onApplicationShutdown 실행 → DB 풀 종료
  app.enableShutdownHooks();
  try {
    await initApp(app);
    await app.listen(process.env.PORT ?? 3000);
  } catch (error) {
    // 포트 충돌 등으로 기동에 실패해도 DB 풀을 정상 종료한다
    await app.close();
    throw error;
  }
}
await bootstrap();
