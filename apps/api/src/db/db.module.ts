/**
 * DB 모듈. `@nestjs/drizzle`(공식)로 Drizzle 인스턴스를 전역 등록한다.
 * - 풀·시간대 훅은 `database.ts`에서 직접 만들고 `db` 옵션으로 넘긴다
 *   (모듈의 `drizzle`+`connection` 방식은 풀 이벤트 훅을 걸 수 없음).
 * - 앱 종료(`app.close()`) 시 모듈이 `db.$client.end()`로 풀을 닫는다(autoCloseConnection 기본 true).
 * - 주입: `@InjectDb() private readonly db: Database`
 */
import { Module } from '@nestjs/common';
import { DrizzleModule, InjectDrizzle } from '@nestjs/drizzle';

import { createDatabase, createPool } from './database.js';
import { resolveDatabaseUrl } from './env.js';

/** Drizzle 인스턴스 주입 데코레이터 (타입은 `Database`) */
export const InjectDb = () => InjectDrizzle();

@Module({
  imports: [
    DrizzleModule.forRootAsync({
      // forRootAsync의 factory는 앱 인스턴스마다 실행된다 → 테스트에서 앱을 여러 번 만들어도 풀이 각각 생기고 각각 닫힌다
      useFactory: () => ({ db: createDatabase(createPool(resolveDatabaseUrl())) }),
    }),
  ],
})
export class DbModule {}
