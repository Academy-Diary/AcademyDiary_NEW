/**
 * 계정·학원·소속 — 마이그레이션 ① `0000_account_core`
 * 기준: docs/dba/changes/2026-12-01-phase1-initial-schema.md 3.1~3.4 (승인 2026-12-02), docs/dba/erd.md v1.1 1장
 *
 * - 제약 이름은 모두 명시한다(fk_/uq_/ix_/ck_). FK는 `foreignKey({ name })`로만 선언(인라인 `.references()` 금지).
 *   FK에 따로 인덱스가 없으면 MariaDB가 FK 이름으로 인덱스를 자동 생성한다(허용, 스냅샷에는 없음).
 * - ON DELETE: 이 파일의 FK는 모두 RESTRICT (업무 데이터는 삭제하지 않고 상태값으로 비활성화 — 소프트 삭제 컬럼 없음).
 * - `user` ↔ `academy`는 FK가 양방향이다. 같은 파일에 두어 모듈 순환 import를 피하고,
 *   FK는 테이블 설정 콜백(지연 평가) 안에서 참조한다. 생성 SQL은 CREATE TABLE 전부 → ALTER TABLE ADD CONSTRAINT 순서.
 * - 대소문자를 무시하는 식별자는 서버가 정규화해 저장하고 `utf8mb4_bin` + CHECK로 강제한다(D-3):
 *   `login_id`·`email` = 소문자, 가족 코드·학원 키 = 대문자.
 * - CHECK 식의 ENUM 리터럴은 shared `domain/` 값과 같아야 한다(값 이름을 바꾸지 않으므로 고정 문자열로 둔다).
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  mysqlEnum,
  mysqlTable,
  type MySqlTableExtraConfigValue,
  unique,
  varchar,
} from 'drizzle-orm/mysql-core';

import { AcademyStatus, MemberRole, MemberStatus, SystemRole, UserStatus } from '@academy/shared/domain';

import { bigintRef, binVarchar, createdAt, idPk, updatedAt, utcDatetime } from './_columns.js';

/** user — 로그인 신원 (사람 1명 = 1행). 삭제하지 않음: 탈퇴 = `status = WITHDRAWN` */
export const user = mysqlTable(
  'user',
  {
    id: idPk(),
    /** 소문자 정규화 저장 (`trim().toLowerCase()`) */
    loginId: binVarchar('login_id', { length: 30 }).notNull(),
    /** 형식 문자열 통째 저장 (예: `scrypt$...`) */
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    name: varchar('name', { length: 50 }).notNull(),
    /** KST 달력 날짜 'YYYY-MM-DD'. 학생 필수(서비스 검증), 학부모·원장·강사는 NULL */
    birthDate: date('birth_date', { mode: 'string' }),
    /** 숫자만 (`01012345678`). UNIQUE 아님 */
    phone: varchar('phone', { length: 20 }),
    /** 소문자·trim 정규화 저장. 원장·강사·학부모 필수(서비스 검증), 학생은 NULL */
    email: binVarchar('email', { length: 255 }),
    /** 저장소 상대 키 (예: `profile/12/ab12.jpg`) */
    profileImageUrl: varchar('profile_image_url', { length: 500 }),
    status: mysqlEnum('status', UserStatus).notNull(),
    systemRole: mysqlEnum('system_role', SystemRole).notNull().default(SystemRole.USER),
    /** 원장·학부모가 비밀번호를 초기화하면 TRUE → 다음 로그인 때 변경 강제 */
    passwordMustChange: boolean('password_must_change').notNull().default(false),
    /** 웹에서 마지막으로 전환한 학원 (기본 학원 선택, 전환 API만 갱신) */
    lastWebAcademyId: bigintRef('last_web_academy_id'),
    /** 모바일에서 마지막으로 전환한 학원 */
    lastMobileAcademyId: bigintRef('last_mobile_academy_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // user ↔ academy 순환 참조 → 반환 타입을 명시해야 TS가 추론 순환(TS7022)을 내지 않는다
  (t): MySqlTableExtraConfigValue[] => [
    unique('uq_user_login_id').on(t.loginId),
    unique('uq_user_email').on(t.email),
    foreignKey({
      name: 'fk_user_last_web_academy_id',
      columns: [t.lastWebAcademyId],
      foreignColumns: [academy.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_user_last_mobile_academy_id',
      columns: [t.lastMobileAcademyId],
      foreignColumns: [academy.id],
    }).onDelete('restrict'),
    check('ck_user_login_id_lower', sql`${t.loginId} = LOWER(${t.loginId})`),
    check('ck_user_email_lower', sql`${t.email} IS NULL OR ${t.email} = LOWER(${t.email})`),
    check('ck_user_phone_digits', sql`${t.phone} IS NULL OR ${t.phone} REGEXP '^[0-9]{9,11}$'`),
  ],
);

/** academy — 학원. 삭제하지 않음: `status`로 관리 */
export const academy = mysqlTable(
  'academy',
  {
    id: idPk(),
    name: varchar('name', { length: 100 }).notNull(),
    address: varchar('address', { length: 255 }),
    /** 숫자만 */
    phone: varchar('phone', { length: 20 }),
    /** 강사 가입용 학원 키. 승인 후 원장이 발급(그전 NULL). 대문자 정규화 */
    teacherJoinKey: binVarchar('teacher_join_key', { length: 20 }),
    teacherJoinKeyIssuedAt: utcDatetime('teacher_join_key_issued_at'),
    status: mysqlEnum('status', AcademyStatus).notNull().default(AcademyStatus.PENDING),
    /** 현재 신청에 대한 마지막 처리 운영자 */
    reviewedByUserId: bigintRef('reviewed_by_user_id'),
    reviewedAt: utcDatetime('reviewed_at'),
    /** 현재 반려 사유 (`REJECTED`일 때만) */
    rejectReason: varchar('reject_reason', { length: 255 }),
    /** 마지막 재신청 시각. 최초 신청 시각 = created_at */
    reappliedAt: utcDatetime('reapplied_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t): MySqlTableExtraConfigValue[] => [
    unique('uq_academy_teacher_join_key').on(t.teacherJoinKey),
    index('ix_academy_status_created_at').on(t.status, t.createdAt),
    foreignKey({
      name: 'fk_academy_reviewed_by_user_id',
      columns: [t.reviewedByUserId],
      foreignColumns: [user.id],
    }).onDelete('restrict'),
    check(
      'ck_academy_teacher_join_key_upper',
      sql`${t.teacherJoinKey} IS NULL OR ${t.teacherJoinKey} = UPPER(${t.teacherJoinKey})`,
    ),
    check(
      'ck_academy_review_state',
      sql`(${t.status} = 'PENDING') = (${t.reviewedAt} IS NULL) AND (${t.reviewedAt} IS NULL) = (${t.reviewedByUserId} IS NULL)`,
    ),
    check('ck_academy_reject_reason', sql`${t.status} = 'REJECTED' OR ${t.rejectReason} IS NULL`),
  ],
);

/** family — 가족 코드 단위. 학부모 최대 2명은 서비스 레이어(가족 행 FOR UPDATE 후 집계). 삭제하지 않음 */
export const family = mysqlTable(
  'family',
  {
    id: idPk(),
    academyId: bigintRef('academy_id').notNull(),
    /** 현재 유효 코드(전역 유일, 평문). 재발급 = 값 교체. 대문자 정규화 */
    code: binVarchar('code', { length: 12 }).notNull(),
    /** 원장 관리용 이름 */
    label: varchar('label', { length: 50 }),
    codeIssuedAt: utcDatetime('code_issued_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('uq_family_code').on(t.code),
    /** 복합 FK 대상 (academy_member.(family_id, academy_id)) — 학원 경계 보장 */
    unique('uq_family_id_academy_id').on(t.id, t.academyId),
    foreignKey({
      name: 'fk_family_academy_id',
      columns: [t.academyId],
      foreignColumns: [academy.id],
    }).onDelete('restrict'),
    check('ck_family_code_upper', sql`${t.code} = UPPER(${t.code})`),
  ],
);

/** academy_member — 학원별 소속·역할 (학원당 1행). 학원 범위 데이터는 이 id를 참조한다. 삭제하지 않음: `LEFT`·`REJECTED` */
export const academyMember = mysqlTable(
  'academy_member',
  {
    id: idPk(),
    academyId: bigintRef('academy_id').notNull(),
    userId: bigintRef('user_id').notNull(),
    role: mysqlEnum('role', MemberRole).notNull(),
    status: mysqlEnum('status', MemberStatus).notNull(),
    /** 학부모·학생만(필수). 원장·강사는 NULL */
    familyId: bigintRef('family_id'),
    /** 처음 ACTIVE가 된 시각(강사 = 원장 승인 시각). 재합류 시 갱신 */
    joinedAt: utcDatetime('joined_at'),
    /** 퇴원·퇴사(LEFT) 시각 */
    leftAt: utcDatetime('left_at'),
    /** 원장이 학원 승인 안내(L-S5d)를 확인한 시각. 원장만 사용 */
    academyApprovalAckedAt: utcDatetime('academy_approval_acked_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('uq_academy_member_academy_id_user_id').on(t.academyId, t.userId),
    /** 복합 FK 인덱스 겸 "가족의 학부모 수·자녀 목록" 조회 */
    index('ix_academy_member_family_id_academy_id_role').on(t.familyId, t.academyId, t.role),
    foreignKey({
      name: 'fk_academy_member_academy_id',
      columns: [t.academyId],
      foreignColumns: [academy.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_academy_member_user_id',
      columns: [t.userId],
      foreignColumns: [user.id],
    }).onDelete('restrict'),
    /** 다른 학원의 가족을 가리킬 수 없음. family_id가 NULL이면 검사 안 함(MATCH SIMPLE) */
    foreignKey({
      name: 'fk_academy_member_family_id_academy_id',
      columns: [t.familyId, t.academyId],
      foreignColumns: [family.id, family.academyId],
    }).onDelete('restrict'),
    check(
      'ck_academy_member_family_role',
      sql`(${t.role} IN ('PARENT', 'STUDENT') AND ${t.familyId} IS NOT NULL) OR (${t.role} IN ('CHIEF', 'TEACHER') AND ${t.familyId} IS NULL)`,
    ),
    check(
      'ck_academy_member_status_dates',
      sql`(${t.status} IN ('ACTIVE', 'LEFT')) = (${t.joinedAt} IS NOT NULL) AND (${t.status} = 'LEFT') = (${t.leftAt} IS NOT NULL)`,
    ),
    check(
      'ck_academy_member_approval_ack',
      sql`${t.role} = 'CHIEF' OR ${t.academyApprovalAckedAt} IS NULL`,
    ),
  ],
);
