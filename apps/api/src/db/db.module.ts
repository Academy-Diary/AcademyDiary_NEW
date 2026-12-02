/**
 * DB 모듈. `@nestjs/drizzle`(공식)로 Drizzle 인스턴스를 전역 등록한다.
 * - 풀·세션 설정 훅은 `database.ts`에서 직접 만들고 `db` 옵션으로 넘긴다
 *   (모듈의 `drizzle`+`connection` 방식은 풀 이벤트 훅을 걸 수 없음).
 * - 기동 시 `SELECT 1`로 접속을 확인한다(QA Q-7). 실패하면 팩토리가 예외를 던져 앱 생성이 실패한다(fail fast)
 *   — `NestFactory.create`는 오류를 기록하고 종료 코드 1로 끝난다. 접속 정보는 오류 메시지에 들어가지 않는다.
 * - 앱 종료(`app.close()`) 시 모듈이 `db.$client.end()`로 풀을 닫는다(autoCloseConnection 기본 true).
 * - 주입: `@InjectDb() private readonly db: Database`
 */
import { Module } from '@nestjs/common';
import { DrizzleModule, InjectDrizzle } from '@nestjs/drizzle';

import { connectDatabase } from './database.js';
import { resolveDatabaseUrl } from './env.js';

/** Drizzle 인스턴스 주입 데코레이터 (타입은 `Database`) */
export const InjectDb = () => InjectDrizzle();

@Module({
  imports: [
    DrizzleModule.forRootAsync({
      // forRootAsync의 factory는 앱 인스턴스마다 실행된다 → 테스트에서 앱을 여러 번 만들어도 풀이 각각 생기고 각각 닫힌다
      useFactory: async () => ({ db: await connectDatabase(resolveDatabaseUrl()) }),
    }),
  ],
})
export class DbModule {}
