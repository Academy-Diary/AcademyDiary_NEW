/**
 * 시드 진입점 — **로컬 개발 전용** (DBA 소유, 제안서 10.3).
 *
 *   pnpm --filter @academy/api db:seed          # 운영자 1명 (SEED_ADMIN_PASSWORD 필수)
 *   pnpm --filter @academy/api db:seed:sample   # 샘플 학원·가족·상태별 계정 (SEED_SAMPLE_PASSWORD 필수, db:seed 먼저)
 *
 * - 비밀번호는 env로만 받는다(코드·저장소에 두지 않음). 출력에 비밀번호·접속 정보를 남기지 않는다.
 * - 안전장치: production 거부, 대상 DB `academy_dev`·로컬 호스트만(`guard.ts`).
 * - 실행은 빌드 결과(`dist/db/seed/cli.js`)로 한다 — 별도 TS 실행기 의존성을 두지 않음.
 */
import { DrizzleQueryError } from 'drizzle-orm';

import { loginIdSchema } from '@academy/shared';

import { connectDatabase } from '../database.js';
import { loadLocalEnv, resolveDatabaseUrl } from '../env.js';
import { getDbErrno, MariaDbErrno } from '../transaction.js';
import { assertSeedTarget, readSeedPassword } from './guard.js';
import { ADMIN_DEFAULTS } from './sample-data.js';
import { seedAdmin, seedSample, type SeedResult } from './seed.js';

type Command = 'admin' | 'sample';

function readAdminLoginId(): string {
  const parsed = loginIdSchema.safeParse(process.env.SEED_ADMIN_LOGIN_ID?.trim() || ADMIN_DEFAULTS.loginId);
  if (!parsed.success) {
    throw new Error('SEED_ADMIN_LOGIN_ID 형식이 올바르지 않습니다: 영문으로 시작하는 4~20자의 영문·숫자·밑줄');
  }
  return parsed.data;
}

async function run(command: Command): Promise<SeedResult> {
  loadLocalEnv();
  const url = resolveDatabaseUrl(process.env);
  assertSeedTarget(process.env, url);
  const adminLoginId = readAdminLoginId();
  const password = readSeedPassword(process.env, command === 'admin' ? 'SEED_ADMIN_PASSWORD' : 'SEED_SAMPLE_PASSWORD');

  const db = await connectDatabase(url, { connectionLimit: 2 });
  try {
    return command === 'admin'
      ? await seedAdmin(db, { loginId: adminLoginId, password })
      : await seedSample(db, { adminLoginId, password });
  } finally {
    await db.$client.end();
  }
}

const command = process.argv[2];
if (command !== 'admin' && command !== 'sample') {
  console.error('사용법: node dist/db/seed/cli.js <admin|sample>');
  process.exitCode = 1;
} else {
  run(command).then(
    (result) => {
      console.log(
        result.created ? `[seed:${command}] ${result.count}개 계정 생성` : `[seed:${command}] ${result.reason}`,
      );
    },
    (error: unknown) => {
      // DB 오류 메시지에는 SQL 파라미터(비밀번호 해시 등)가 섞이므로 errno만 출력한다. 그 밖(시드 자체 검사)은 값 없는 메시지
      // (접속 실패 `DatabaseConnectionError`·설정 오류는 값 없는 메시지라 그대로 출력)
      const errno = getDbErrno(error);
      const hint = errno === MariaDbErrno.DUP_ENTRY ? ' — 이미 있는 값과 충돌(아이디·이메일·가족 코드 확인)' : '';
      const message =
        error instanceof DrizzleQueryError
          ? `시드 쿼리 실패 (errno=${errno ?? 'unknown'})${hint}`
          : error instanceof Error
            ? error.message
            : '알 수 없는 오류';
      console.error(`[seed:${command}] 실패: ${message}`);
      process.exitCode = 1;
    },
  );
}
