// 반드시 첫 import: 다른 모듈이 평가되기 전에 로컬 .env를 읽는다 (load-env.ts 설명, QA N5)
import './load-env.js';

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp, initApp } from './app.setup.js';
import { AppLogger } from './common/logging/app-logger.js';
import { assertArgon2Available } from './auth/password/password-hasher.js';
import { loadAppConfig } from './config/app-config.js';

async function bootstrap() {
  // 환경변수 검증 (PORT·CORS_ORIGINS·LOG_FORMAT·NODE_ENV·인증·TRUST_PROXY). 잘못되면 DB 접속 전에 AppConfigError로 기동을 멈춘다
  const config = loadAppConfig();
  // 비밀번호 해시(Node 내장 argon2id)를 쓸 수 없는 Node 빌드면 기동을 멈춘다 (decisions/auth.md 3.4)
  assertArgon2Available();
  // DB 접속 확인(SELECT 1)에 실패하면 여기서 앱 생성이 실패하고 프로세스가 종료된다 (DbModule). 설정은 AppConfig로 주입된다
  const app = await NestFactory.create(AppModule.forRoot(config), { logger: new AppLogger(config.logFormat) });
  // 요청 ID·접근 로그·no-store·보안 헤더·CSRF·CORS·trust proxy·JSON 전용 검사·/api/v1 접두사·예외 필터·검증 파이프·응답 직렬화
  configureApp(app, { corsOrigins: config.corsOrigins, trustProxy: config.trustProxy });
  // SIGTERM 등에서 onApplicationShutdown 실행 → DB 풀 종료
  app.enableShutdownHooks();
  try {
    await initApp(app);
    await app.listen(config.port);
  } catch (error) {
    // 포트 충돌 등으로 기동에 실패해도 DB 풀을 정상 종료한다
    await app.close();
    throw error;
  }
}
await bootstrap();
