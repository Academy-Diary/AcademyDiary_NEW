import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { loadLocalEnv } from './db/env.js';

// 로컬 개발: apps/api/.env → 루트 .env (실행 위치 무관, 이미 설정된 값은 유지, production에서는 건너뜀)
loadLocalEnv();

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174').split(','),
    credentials: true,
  });
  // SIGTERM 등에서 onApplicationShutdown 실행 → DB 풀 종료
  app.enableShutdownHooks();
  try {
    await app.listen(process.env.PORT ?? 3000);
  } catch (error) {
    // 포트 충돌 등으로 기동에 실패해도 DB 풀을 정상 종료한다
    await app.close();
    throw error;
  }
}
await bootstrap();
