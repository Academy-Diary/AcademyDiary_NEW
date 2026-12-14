/**
 * 로그인(·로그아웃) 저장소 — 01-auth 3.1·3.5, 9장 인덱스. `db.query` 금지(select·insert·update만).
 * 트랜잭션 안에서도 부를 수 있게 첫 인자로 `DbOrTx`를 받는다. 오류 메시지·로그에 토큰·해시·비밀번호를 넣지 않는다.
 */
import type { AuthProduct, RefreshTransport, SessionRevokeReason } from '@academy/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';

import type { DbOrTx } from '../db/database.js';
import { authSession, refreshToken, user } from '../db/schema/index.js';
import type { SessionUserRecord } from './session/membership.repository.js';

/** 로그인 사용자 = 세션 응답·기본 학원에 필요한 값 + 저장된 해시 */
export interface LoginUserRecord extends SessionUserRecord {
  passwordHash: string;
}

/** 정규화한 로그인 아이디로 사용자 (`uq_user_login_id`). 없으면 null — 탈퇴 판정은 호출하는 쪽이 한다 */
export async function findLoginUser(db: DbOrTx, loginId: string): Promise<LoginUserRecord | null> {
  const rows = await db
    .select({
      id: user.id,
      loginId: user.loginId,
      name: user.name,
      status: user.status,
      systemRole: user.systemRole,
      lastWebAcademyId: user.lastWebAcademyId,
      lastMobileAcademyId: user.lastMobileAcademyId,
      passwordHash: user.passwordHash,
    })
    .from(user)
    .where(eq(user.loginId, loginId))
    .limit(1);
  return rows[0] ?? null;
}

export interface NewLoginSession {
  userId: number;
  product: AuthProduct;
  refreshTransport: RefreshTransport;
  /** 로그인 시각(초 단위) — 세션 생성·마지막 사용 시각 */
  now: Date;
  /** now + 제품별 refresh 수명. 첫 refresh 토큰의 만료도 같은 값 */
  expiresAt: Date;
  /** refresh 원문의 SHA-256 hex (원문은 저장하지 않는다) */
  tokenHash: string;
}

/** 로그인 세션 + 첫 refresh 토큰 (3.1-8 — 트랜잭션 안에서 부른다). 세션 id(= access `sid`) */
export async function insertSessionWithToken(db: DbOrTx, s: NewLoginSession): Promise<number> {
  const [session] = await db
    .insert(authSession)
    .values({
      userId: s.userId,
      product: s.product,
      refreshTransport: s.refreshTransport,
      lastUsedAt: s.now,
      expiresAt: s.expiresAt,
      createdAt: s.now,
    })
    .$returningId();
  const sessionId = session!.id;
  await db.insert(refreshToken).values({ sessionId, tokenHash: s.tokenHash, expiresAt: s.expiresAt, createdAt: s.now });
  return sessionId;
}

/** refresh 토큰 해시로 세션 id (`uq_refresh_token_token_hash`). 사용한 토큰·폐기된 세션도 찾는다(로그아웃 3.5-1 "사용한 refresh여도 인정") */
export async function findSessionIdByRefreshTokenHash(db: DbOrTx, tokenHash: string): Promise<number | null> {
  const rows = await db
    .select({ sessionId: refreshToken.sessionId })
    .from(refreshToken)
    .where(eq(refreshToken.tokenHash, tokenHash))
    .limit(1);
  return rows[0]?.sessionId ?? null;
}

/** 세션 폐기. 이미 폐기된 세션은 그대로 둔다(처음 사유·시각 유지 — 3.5-2) */
export async function revokeSession(db: DbOrTx, sessionId: number, reason: SessionRevokeReason, now: Date): Promise<void> {
  await db
    .update(authSession)
    .set({ revokedAt: now, revokeReason: reason })
    .where(and(eq(authSession.id, sessionId), isNull(authSession.revokedAt)));
}

/**
 * 약한 해시를 새 해시로 교체 (3.1-6). 저장된 값이 **아직 옛 해시일 때만** 바꾼다 —
 * 검증과 교체 사이에 비밀번호가 바뀌었으면(1-6 재설정 등) 새 비밀번호를 옛 비밀번호의 해시로 덮어쓰지 않게.
 * `password_hash`는 기본 콜레이션(대소문자 무시)이라 PHC 문자열(base64, 대소문자 구분)은 `utf8mb4_bin`으로 정확히 비교한다.
 */
export async function updatePasswordHashIfUnchanged(db: DbOrTx, userId: number, oldHash: string, newHash: string): Promise<void> {
  await db
    .update(user)
    .set({ passwordHash: newHash })
    .where(and(eq(user.id, userId), sql`${user.passwordHash} COLLATE utf8mb4_bin = ${oldHash}`));
}
