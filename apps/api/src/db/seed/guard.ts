/**
 * 시드 안전장치 (DBA 제안서 2026-12-01-phase1-initial-schema.md 10.3) — **로컬 개발 전용**.
 *
 * - `NODE_ENV=production`이면 거부한다.
 * - 대상 DB 이름이 `academy_dev`가 아니면 거부한다(`academy_test`에는 시드하지 않음 — 테스트는 자체 픽스처).
 * - 호스트가 로컬(127.0.0.1·localhost·::1)이 아니면 거부한다(DBA 추가 — 원격 DB 이름이 우연히 같은 경우 방지).
 *   한계: SSH 터널 등으로 로컬 포트에 연결한 원격 DB는 구분하지 못한다(QA I-3 — `.env.example`에 안내).
 * - 오류 메시지에 접속 URL·사용자·비밀번호를 넣지 않는다.
 * - 이 파일은 Nest·DB 드라이버를 import하지 않는다(단위 테스트가 그대로 부른다).
 */
import { passwordSchema } from '@academy/shared';

import type { Env } from '../env.js';

/** 시드를 넣을 수 있는 유일한 DB */
export const SEED_TARGET_DB = 'academy_dev';

const LOCAL_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** 시드 실행 대상 검사. 통과하지 못하면 값 없는 `Error` */
export function assertSeedTarget(env: Env, databaseUrl: string): void {
  // 대소문자·공백이 달라도 production으로 본다 (앱 설정보다 엄격하게 — QA I-1)
  if (env.NODE_ENV?.trim().toLowerCase() === 'production') {
    throw new Error('NODE_ENV=production에서는 시드를 실행할 수 없습니다 (개발 전용)');
  }
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DB 접속 URL 형식이 올바르지 않습니다 (값은 출력하지 않음)');
  }
  // 디코딩하지 않고 원문 그대로 비교한다: `academy%5Fdev`처럼 인코딩된 이름은 드라이버 해석과 어긋날 수 있어 거부 (QA I-2)
  if (parsed.pathname !== `/${SEED_TARGET_DB}`) {
    throw new Error(`시드 대상 DB는 ${SEED_TARGET_DB}만 허용합니다 (academy_test 등 다른 DB에는 넣지 않음)`);
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error('시드는 로컬 DB(127.0.0.1·localhost·::1)에만 실행할 수 있습니다');
  }
}

/**
 * 시드 비밀번호를 env에서 읽어 형식 검사(shared `passwordSchema` — 8~64자, 영문+숫자, ASCII 출력 문자)까지 한다.
 * 값이 없거나 형식이 틀리면 변수 이름만 담은 오류. trim하지 않는다(로그인 때와 같은 값이어야 함).
 */
export function readSeedPassword(env: Env, key: 'SEED_ADMIN_PASSWORD' | 'SEED_SAMPLE_PASSWORD'): string {
  const value = env[key];
  if (value === undefined || value === '') {
    throw new Error(`${key}가 필요합니다 (apps/api/.env — 개발 전용 비밀번호, 저장소에 남기지 않음)`);
  }
  if (!passwordSchema.safeParse(value).success) {
    throw new Error(`${key} 형식이 올바르지 않습니다: 영문과 숫자를 섞어 8~64자, 공백·한글 불가`);
  }
  return value;
}
