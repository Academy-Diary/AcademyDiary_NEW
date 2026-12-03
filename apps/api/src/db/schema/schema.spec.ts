/**
 * 스키마 규칙 검사 (DB 접속 없음).
 * - 제약 이름 명시·접두어(fk_/uq_/ix_/ck_<테이블>_)·64자 이내 (C1)
 * - ENUM 값·순서 = shared `domain/` 상수 (C6)
 * - 정규화 식별자·토큰 열 = utf8mb4_bin
 */
import { getTableConfig, type MySqlTable } from 'drizzle-orm/mysql-core';
import { describe, expect, it } from 'vitest';

import {
  AcademyStatus,
  AuthProduct,
  MemberRole,
  MemberStatus,
  RefreshTransport,
  SessionRevokeReason,
  SystemRole,
  UserStatus,
} from '@academy/shared/domain';

import * as schema from './index.js';

const tables = Object.values(schema) as MySqlTable[];

describe('스키마 규칙', () => {
  it('① account_core 테이블 6개를 내보낸다', () => {
    expect(tables.map((t) => getTableConfig(t).name).sort()).toEqual(
      ['academy', 'academy_member', 'auth_session', 'family', 'refresh_token', 'user'].sort(),
    );
  });

  it.each(tables.map((t) => [getTableConfig(t).name, t] as const))(
    '%s: 제약 이름이 접두어 규칙을 따르고 64자 이내다',
    (name, table) => {
      const config = getTableConfig(table);
      const names = [
        ...config.foreignKeys.map((fk) => ['fk_', fk.getName()] as const),
        ...config.uniqueConstraints.map((uq) => ['uq_', uq.getName()] as const),
        ...config.indexes.map((ix) => ['ix_', ix.config.name] as const),
        ...config.checks.map((ck) => ['ck_', ck.name] as const),
      ];
      for (const [prefix, maybeName] of names) {
        // 이름을 명시하지 않으면 undefined → 실패
        const constraintName = maybeName ?? '';
        expect(constraintName.startsWith(`${prefix}${name}_`)).toBe(true);
        expect(constraintName.length).toBeLessThanOrEqual(64);
      }
    },
  );

  it('ENUM 값·순서가 shared 상수와 같다', () => {
    const enumValues = (table: MySqlTable, column: string) =>
      (getTableConfig(table).columns.find((c) => c.name === column) as unknown as { enumValues: string[] })
        .enumValues;

    expect(enumValues(schema.user, 'status')).toEqual(Object.values(UserStatus));
    expect(enumValues(schema.user, 'system_role')).toEqual(Object.values(SystemRole));
    expect(enumValues(schema.academy, 'status')).toEqual(Object.values(AcademyStatus));
    expect(enumValues(schema.academyMember, 'role')).toEqual(Object.values(MemberRole));
    expect(enumValues(schema.academyMember, 'status')).toEqual(Object.values(MemberStatus));
    expect(enumValues(schema.authSession, 'product')).toEqual(Object.values(AuthProduct));
    expect(enumValues(schema.authSession, 'refresh_transport')).toEqual(Object.values(RefreshTransport));
    expect(enumValues(schema.authSession, 'revoke_reason')).toEqual(Object.values(SessionRevokeReason));
  });

  it('정규화 식별자·코드·토큰 열은 utf8mb4_bin이다', () => {
    const binColumns: [MySqlTable, string][] = [
      [schema.user, 'login_id'],
      [schema.user, 'email'],
      [schema.academy, 'teacher_join_key'],
      [schema.family, 'code'],
      [schema.refreshToken, 'token_hash'],
    ];
    for (const [table, column] of binColumns) {
      const col = getTableConfig(table).columns.find((c) => c.name === column);
      expect(col?.getSQLType()).toContain('COLLATE utf8mb4_bin');
    }
  });
});
