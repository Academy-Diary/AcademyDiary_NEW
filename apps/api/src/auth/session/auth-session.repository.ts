/**
 * 로그인 세션 조회 — `AuthGuard`가 요청마다 부른다(01-auth 4.1). `auth_session` PK + `user` PK 한 쿼리.
 * 세션 응답용 사용자 조회(`findSessionUser` — 아이디·이름·`last_*`)와는 읽는 열이 달라 합치지 않는다(가드는 상태·권한만).
 */
import type { AuthProduct, SystemRole, UserStatus } from '@academy/shared';
import { eq } from 'drizzle-orm';

import type { DbOrTx } from '../../db/database.js';
import { authSession, user } from '../../db/schema/index.js';

export interface AuthSessionRecord {
  userId: number;
  product: AuthProduct;
  expiresAt: Date;
  revokedAt: Date | null;
  userStatus: UserStatus;
  systemRole: SystemRole;
}

/** 세션 + 그 사용자. 없으면 null */
export async function findAuthSession(db: DbOrTx, sessionId: number): Promise<AuthSessionRecord | null> {
  const rows = await db
    .select({
      userId: authSession.userId,
      product: authSession.product,
      expiresAt: authSession.expiresAt,
      revokedAt: authSession.revokedAt,
      userStatus: user.status,
      systemRole: user.systemRole,
    })
    .from(authSession)
    .innerJoin(user, eq(user.id, authSession.userId))
    .where(eq(authSession.id, sessionId))
    .limit(1);
  return rows[0] ?? null;
}
