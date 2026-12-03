/**
 * 로그인 세션·refresh 토큰 — 마이그레이션 ① `0000_account_core`
 * 기준: docs/dba/changes/2026-12-01-phase1-initial-schema.md 3.7·3.8 (승인 2026-12-02), docs/backend/api/00-common.md 7장
 *
 * - 인증 부속 테이블이라 부모 삭제 시 CASCADE (사용자 하드 삭제는 없지만 테스트 정리·부속 데이터 원칙).
 * - 소프트 삭제 없음. 만료·폐기 후 30일이 지난 세션은 배치로 하드 삭제(→ refresh_token CASCADE).
 * - `updated_at` 없음: 바뀌는 값(last_used_at·expires_at·revoked_at·used_at)이 각각 시각이다.
 */
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, mysqlEnum, mysqlTable, unique } from 'drizzle-orm/mysql-core';

import { AuthProduct, RefreshTransport, SessionRevokeReason } from '@academy/shared/domain';

import { bigintRef, binVarchar, createdAt, idPk, utcDatetime } from './_columns.js';
import { user } from './account.js';

/** auth_session — 로그인 세션 = refresh family. id = access 토큰의 `sid` */
export const authSession = mysqlTable(
  'auth_session',
  {
    id: idPk(),
    userId: bigintRef('user_id').notNull(),
    /** 로그인 때 고정 */
    product: mysqlEnum('product', AuthProduct).notNull(),
    /** 다른 방식으로 온 refresh 거부 */
    refreshTransport: mysqlEnum('refresh_transport', RefreshTransport).notNull(),
    /** 마지막 재발급(또는 로그인) 시각 */
    lastUsedAt: utcDatetime('last_used_at').notNull(),
    /** 슬라이딩: 재발급마다 now + TTL(웹 7일·앱 60일) */
    expiresAt: utcDatetime('expires_at').notNull(),
    revokedAt: utcDatetime('revoked_at'),
    revokeReason: mysqlEnum('revoke_reason', SessionRevokeReason),
    /** 로그인 시각 */
    createdAt: createdAt(),
  },
  (t) => [
    /** 사용자의 살아 있는 세션 전체 폐기. fk_auth_session_user_id 인덱스 겸용 */
    index('ix_auth_session_user_id_revoked_at').on(t.userId, t.revokedAt),
    index('ix_auth_session_expires_at').on(t.expiresAt),
    index('ix_auth_session_revoked_at').on(t.revokedAt),
    foreignKey({
      name: 'fk_auth_session_user_id',
      columns: [t.userId],
      foreignColumns: [user.id],
    }).onDelete('cascade'),
    check('ck_auth_session_revoke', sql`(${t.revokedAt} IS NULL) = (${t.revokeReason} IS NULL)`),
    // 주의(테스트·시드): 이미 만료된 세션 행은 expires_at만 과거로 넣으면 created_at(DB 기본값 = 지금) 때문에
    // 이 CHECK에 걸린다(4025, academy_test 실측). created_at도 expires_at보다 과거로 명시할 것.
    check('ck_auth_session_expiry', sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

/** refresh_token — 회전되는 refresh 토큰. 사용한 토큰은 세션이 정리될 때까지 지우지 않는다(재사용 탐지) */
export const refreshToken = mysqlTable(
  'refresh_token',
  {
    id: idPk(),
    sessionId: bigintRef('session_id').notNull(),
    /** 원문(256비트 base64url)의 SHA-256 hex. 원문 저장 금지 */
    tokenHash: binVarchar('token_hash', { length: 64 }).notNull(),
    /** 발급 시점의 세션 만료값 */
    expiresAt: utcDatetime('expires_at').notNull(),
    /** 회전 시각 (재사용 탐지·10초 유예) */
    usedAt: utcDatetime('used_at'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('uq_refresh_token_token_hash').on(t.tokenHash),
    foreignKey({
      name: 'fk_refresh_token_session_id',
      columns: [t.sessionId],
      foreignColumns: [authSession.id],
    }).onDelete('cascade'),
    check('ck_refresh_token_hash_len', sql`CHAR_LENGTH(${t.tokenHash}) = 64`),
  ],
);
