/**
 * 인증 e2e 픽스처 — 테스트 DB 초기화 + 사용자·학원·소속 행 만들기 (1-1 계획 3.5, 결정 Q3).
 *
 * - 격리(Q3 = A): 파일마다 `beforeEach`에서 `truncateTestTables()`. 기본 학원·소속 목록 판정은 "그 사용자의 소속 전체"를 보므로
 *   남은 행이 결과를 흔들지 않게 비운다. 접속한 DB 이름이 `_test`로 끝나는지 먼저 확인한다(e2e는 파일 직렬 — `fileParallelism: false`).
 * - 비우는 대상은 고정 목록이 아니라 **테스트 DB의 모든 테이블**(마이그레이션 이력 제외)이다(QA A4 Y-4). 고정 목록은 ② 마이그레이션
 *   (`device_token` 등)에서 계정 테이블을 참조하는 테이블이 생겨도 빠뜨리기 쉽고, FK를 끈 채 부모만 비우면 남은 자식 행이
 *   다음 테스트의 같은 id 사용자·학원에 조용히 붙는다. 이름은 information_schema에서 읽고 식별자 형식을 확인한 뒤 백틱으로 쓴다.
 * - id 시작값(QA A4 O-1): TRUNCATE는 AUTO_INCREMENT를 1로 되돌려 학원 id와 소속 id가 1, 2, …로 맞물린다 → 조인 키를 잘못 써도
 *   테스트가 통과한다. 그래서 테이블 이름순 i번째 테이블을 `(i + 1) × 1000 + 1`부터 시작한다(테스트 DB에서만 — 지금은
 *   academy 1001 · academy_member 2001 · auth_session 3001 · family 4001 · refresh_token 5001 · user 6001).
 * - `FOREIGN_KEY_CHECKS`는 세션 변수라 풀에서 연결 하나를 잡아 그 연결에서만 끄고 켠다. 다시 켜지 못한 연결은 버린다(QA I-5).
 * - 행은 DB CHECK를 지키는 기본값으로 만든다: 학원 `PENDING` ↔ 처리 정보 없음, 소속 `ACTIVE`·`LEFT` ↔ `joined_at`, 학부모·학생 ↔ 가족.
 * - 비밀번호 해시는 기본이 로그인하지 않는 테스트용 더미 문자열이다. 로그인 e2e는 `passwordHash`로 실제 해시를 넣는다(A6).
 */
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
import type { RowDataPacket } from 'mysql2';

import type { Database } from '../../src/db/database.js';
import { academy, academyMember, authSession, family, user } from '../../src/db/schema/index.js';
import { MIGRATIONS_TABLE } from '../setup/test-database-url.js';

/** 테이블마다 id 범위 간격 (한 테스트에서 테이블당 1,000행 미만 전제) */
export const ID_RANGE = 1000;
const SAFE_IDENTIFIER = /^[A-Za-z0-9_]+$/;

export async function truncateTestTables(db: Database): Promise<void> {
  const connection = await db.$client.getConnection();
  let fkChecksOff = false;
  try {
    const [current] = await connection.query<RowDataPacket[]>('SELECT DATABASE() AS db');
    const name = String(current[0]?.db ?? '');
    if (!name.endsWith('_test') || name === '_test') {
      throw new Error(`테스트 DB가 아니어서 테이블을 비우지 않습니다 (현재: ${name || '(없음)'})`);
    }
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT table_name AS name, auto_increment AS ai FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name`,
    );
    const tables = rows
      .map((r) => ({ name: String(r.name), hasAutoIncrement: r.ai !== null }))
      .filter((t) => t.name !== MIGRATIONS_TABLE);
    if (tables.some((t) => !SAFE_IDENTIFIER.test(t.name))) throw new Error('테이블 이름 형식이 예상과 달라 비우지 않습니다');

    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    fkChecksOff = true;
    for (const [i, t] of tables.entries()) {
      await connection.query(`TRUNCATE TABLE \`${t.name}\``);
      if (t.hasAutoIncrement) await connection.query(`ALTER TABLE \`${t.name}\` AUTO_INCREMENT = ${(i + 1) * ID_RANGE + 1}`);
    }
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');
    fkChecksOff = false;
  } finally {
    if (fkChecksOff) connection.destroy();
    else connection.release();
  }
}

let seq = 0;
const nextSeq = () => `${Date.now().toString(36)}${(seq++).toString(36)}`.slice(-10);

/** 지금 − n일 (초 단위로 자름 — DATETIME 정밀도) */
export const daysAgo = (n: number) => new Date(Math.floor((Date.now() - n * 86_400_000) / 1000) * 1000);

export interface UserFixture {
  loginId?: string;
  name?: string;
  status?: UserStatus;
  systemRole?: SystemRole;
  lastWebAcademyId?: number | null;
  lastMobileAcademyId?: number | null;
  /** 로그인 e2e용 실제 해시 (기본: 검증할 수 없는 더미 문자열) */
  passwordHash?: string;
}

export async function createUser(db: Database, o: UserFixture = {}): Promise<number> {
  const [row] = await db
    .insert(user)
    .values({
      loginId: o.loginId ?? `u_${nextSeq()}`,
      passwordHash: o.passwordHash ?? 'fixture-not-a-real-hash',
      name: o.name ?? '테스트',
      status: o.status ?? UserStatus.ACTIVE,
      systemRole: o.systemRole ?? SystemRole.USER,
      lastWebAcademyId: o.lastWebAcademyId ?? null,
      lastMobileAcademyId: o.lastMobileAcademyId ?? null,
    })
    .$returningId();
  return row!.id;
}

export interface AcademyFixture {
  name?: string;
  status?: AcademyStatus;
  /** `REJECTED`일 때만 */
  rejectReason?: string;
  reappliedAt?: Date;
  createdAt?: Date;
  /** 처리한 운영자(`PENDING`이 아닐 때). 없으면 운영자 계정을 새로 만든다 */
  reviewedByUserId?: number;
}

/**
 * 학원. `PENDING`이 아니면 처리 정보가 필수(`ck_academy_review_state`)라, `reviewedByUserId`를 주지 않으면
 * 운영자 계정을 학원마다 하나씩 만든다(Gemini L-2). 사용자 수·목록을 세는 테스트는 운영자를 한 번 만들어 넘긴다.
 */
export async function createAcademy(db: Database, o: AcademyFixture = {}): Promise<number> {
  const status = o.status ?? AcademyStatus.APPROVED;
  const reviewer =
    status === AcademyStatus.PENDING ? null : (o.reviewedByUserId ?? (await createUser(db, { systemRole: SystemRole.ADMIN })));
  const [row] = await db
    .insert(academy)
    .values({
      name: o.name ?? `학원 ${nextSeq()}`,
      status,
      reviewedByUserId: reviewer,
      reviewedAt: reviewer === null ? null : daysAgo(1),
      rejectReason: o.rejectReason ?? null,
      reappliedAt: o.reappliedAt ?? null,
      ...(o.createdAt ? { createdAt: o.createdAt } : {}),
    })
    .$returningId();
  return row!.id;
}

export interface MemberFixture {
  role?: MemberRole;
  status?: MemberStatus;
  /** 소속 행 생성 시각 (기본: DB 현재 시각) */
  createdAt?: Date;
  /** `ACTIVE`·`LEFT`면 기본 10일 전 */
  joinedAt?: Date;
  academyApprovalAckedAt?: Date;
}

/** 소속. 학부모·학생이면 그 학원의 가족을 새로 만든다(`ck_academy_member_family_role`) */
export async function createMember(db: Database, userId: number, academyId: number, o: MemberFixture = {}): Promise<number> {
  const role = o.role ?? MemberRole.TEACHER;
  const status = o.status ?? MemberStatus.ACTIVE;
  const joined = status === MemberStatus.ACTIVE || status === MemberStatus.LEFT;
  let familyId: number | null = null;
  if (role === MemberRole.PARENT || role === MemberRole.STUDENT) {
    const [f] = await db
      .insert(family)
      .values({ academyId, code: `F${nextSeq()}`.toUpperCase().slice(0, 12), codeIssuedAt: daysAgo(30) })
      .$returningId();
    familyId = f!.id;
  }
  const [row] = await db
    .insert(academyMember)
    .values({
      academyId,
      userId,
      role,
      status,
      familyId,
      joinedAt: joined ? (o.joinedAt ?? daysAgo(10)) : null,
      leftAt: status === MemberStatus.LEFT ? daysAgo(1) : null,
      academyApprovalAckedAt: o.academyApprovalAckedAt ?? null,
      ...(o.createdAt ? { createdAt: o.createdAt } : {}),
    })
    .$returningId();
  return row!.id;
}

export interface SessionFixture {
  product?: AuthProduct;
  /** 기본 7일 뒤 */
  expiresAt?: Date;
  /** 주면 `LOGOUT`으로 폐기된 세션 */
  revokedAt?: Date;
}

/** 로그인 세션(refresh 토큰 행 없음). `created_at` 2일 전 — 만료 세션도 `ck_auth_session_expiry`(expires_at > created_at)를 지키게 */
export async function createSession(db: Database, userId: number, o: SessionFixture = {}): Promise<number> {
  const createdAt = daysAgo(2);
  const [row] = await db
    .insert(authSession)
    .values({
      userId,
      product: o.product ?? AuthProduct.WEB,
      refreshTransport: RefreshTransport.COOKIE,
      lastUsedAt: createdAt,
      expiresAt: o.expiresAt ?? daysAgo(-7),
      revokedAt: o.revokedAt ?? null,
      revokeReason: o.revokedAt ? SessionRevokeReason.LOGOUT : null,
      createdAt,
    })
    .$returningId();
  return row!.id;
}
