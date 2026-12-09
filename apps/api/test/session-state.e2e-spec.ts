/**
 * 세션 상태 계산 (1-1 A4) — 실제 테스트 DB에서 조회·조립 확인. 판정 규칙은 단위 테스트(`session-state.spec.ts`)가,
 * 여기서는 쿼리가 맞는 행을 읽는지, 특히 **다른 사용자·다른 학원의 소속이 섞이지 않는지**를 본다.
 * 테이블마다 id 시작값이 달라(학원 1001~, 소속 2001~ — `truncateTestTables`) 조인 키·열을 잘못 써도 드러난다(QA O-1).
 */
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  AcademyStatus,
  AuthProduct,
  MemberRole,
  MemberStatus,
  SessionResponseSchema,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';
import type { App } from 'supertest/types.js';

import {
  findMembershipByAcademy,
  findMembershipsByUser,
  findSessionUser,
} from '../src/auth/session/membership.repository.js';
import { SessionService } from '../src/auth/session/session.service.js';
import type { Database } from '../src/db/database.js';
import { createAcademy, createMember, createUser, daysAgo, truncateTestTables } from './support/auth-fixtures.js';
import { createTestApp } from './support/test-app.js';

/** 어느 테이블의 id 범위(1001 ~ 테이블 수 × 1000)에도 들지 않는 id */
const MISSING_ID = 999_999;

describe('세션 상태 계산 (실제 테스트 DB)', () => {
  let app: INestApplication<App> | undefined;
  let db: Database;
  let service: SessionService;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    service = new SessionService(db);
  });

  afterAll(async () => {
    try {
      if (app) await truncateTestTables(db);
    } finally {
      await app?.close();
    }
  });

  beforeEach(async () => {
    await truncateTestTables(db);
  });

  it('사용자의 소속만 학원 정보와 함께 읽는다 (다른 사용자의 소속은 섞이지 않음)', async () => {
    // 시각은 한 번만 계산해 넣은 값과 기대값을 같게 한다
    const applied = daysAgo(5);
    const reapplied = daysAgo(2);
    const academyId = await createAcademy(db, {
      name: '다온수학학원',
      status: AcademyStatus.REJECTED,
      rejectReason: '서류 보완',
      createdAt: applied,
      reappliedAt: reapplied,
    });
    const chief = await createUser(db);
    const other = await createUser(db);
    const memberId = await createMember(db, chief, academyId, { role: MemberRole.CHIEF, createdAt: applied, joinedAt: applied });
    await createMember(db, other, academyId, { role: MemberRole.TEACHER, status: MemberStatus.PENDING });

    const rows = await findMembershipsByUser(db, chief);
    expect(rows).toEqual([
      {
        memberId,
        academyId,
        academyName: '다온수학학원',
        academyStatus: AcademyStatus.REJECTED,
        role: MemberRole.CHIEF,
        memberStatus: MemberStatus.ACTIVE,
        joinedAt: applied,
        createdAt: applied,
        academyApprovalAckedAt: null,
        academyRejectReason: '서류 보완',
        academyCreatedAt: applied,
        academyReappliedAt: reapplied,
      },
    ]);
    // 학원 id와 소속 id가 다른 값이어야 조인 키(academy.id = academy_member.academy_id)·memberId 열 오류가 드러난다
    expect(rows[0]!.memberId).not.toBe(rows[0]!.academyId);
  });

  it('학원 하나의 소속: 본인 행만, 다른 사람의 학원·없는 학원은 null', async () => {
    const mine = await createAcademy(db);
    const theirs = await createAcademy(db);
    const me = await createUser(db);
    const someone = await createUser(db);
    await createMember(db, me, mine);
    await createMember(db, someone, theirs);

    expect((await findMembershipByAcademy(db, me, mine))?.academyId).toBe(mine);
    expect(await findMembershipByAcademy(db, me, theirs)).toBeNull();
    expect(await findMembershipByAcademy(db, me, MISSING_ID)).toBeNull();
  });

  it('세션 사용자: 응답·기본 학원에 필요한 값만 읽고 비밀번호 해시는 없다', async () => {
    const academyId = await createAcademy(db);
    const id = await createUser(db, { loginId: 'daon_chief', name: '김다온', lastWebAcademyId: academyId });
    const found = await findSessionUser(db, id);
    expect(found).toEqual({
      id,
      loginId: 'daon_chief',
      name: '김다온',
      status: UserStatus.ACTIVE,
      systemRole: 'USER',
      lastWebAcademyId: academyId,
      lastMobileAcademyId: null,
    });
    expect(await findSessionUser(db, MISSING_ID)).toBeNull();
  });

  it('원장 승인 대기 학원 + 강사 승인 대기 학원 → 세션 응답 (01-auth 3.4 예시)', async () => {
    const pending = await createAcademy(db, { name: '다온수학학원', status: AcademyStatus.PENDING });
    const other = await createAcademy(db, { name: '한빛영어학원' });
    const userId = await createUser(db);
    await createMember(db, userId, pending, { role: MemberRole.CHIEF, createdAt: daysAgo(1) });
    await createMember(db, userId, other, { role: MemberRole.TEACHER, status: MemberStatus.PENDING, createdAt: daysAgo(3) });
    const user = (await findSessionUser(db, userId))!;

    const academyId = await service.resolveDefaultAcademyId(user, AuthProduct.WEB);
    expect(academyId).toBe(pending); // 2단계 해당 없음 → 3단계(가장 늦게 만든 소속)
    const session = await service.buildSession(user, AuthProduct.WEB, academyId);
    expect(SessionResponseSchema.parse(session)).toEqual(session);
    expect(session.state).toBe(SessionState.ACADEMY_PENDING);
    expect(session.activeAcademy?.academyName).toBe('다온수학학원');
    // 서버 순서는 보장하지 않으므로 학원 id → selectable 표로 비교한다
    expect(new Map(session.memberships.map((m) => [m.academyId, m.selectable]))).toEqual(
      new Map([
        [pending, true],
        [other, false],
      ]),
    );
  });

  it('다른 사용자 학원의 id를 aid로 줘도 그 학원 정보가 나오지 않는다', async () => {
    const theirs = await createAcademy(db, { name: '남의학원' });
    const someone = await createUser(db);
    await createMember(db, someone, theirs);
    const me = (await findSessionUser(db, await createUser(db)))!;

    const session = await service.buildSession(me, AuthProduct.WEB, theirs);
    expect(session.state).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(session.activeAcademy).toBeNull();
    expect(session.memberships).toEqual([]);
    expect(await service.resolveDefaultAcademyId(me, AuthProduct.WEB)).toBeNull();
  });

  it('MOBILE: 학부모 LEFT 학원 → MEMBERSHIP_INACTIVE·목록 제외, 동의 대기 학생 → CONSENT_PENDING (Gemini L-1)', async () => {
    const reviewer = await createUser(db, { systemRole: SystemRole.ADMIN });
    const sky = await createAcademy(db, { name: '하늘학원', reviewedByUserId: reviewer });
    const sea = await createAcademy(db, { name: '바다학원', reviewedByUserId: reviewer });
    const parentId = await createUser(db, { lastMobileAcademyId: sea });
    const skyMember = await createMember(db, parentId, sky, { role: MemberRole.PARENT });
    await createMember(db, parentId, sea, { role: MemberRole.PARENT, status: MemberStatus.LEFT });
    const parent = (await findSessionUser(db, parentId))!;

    expect(await service.resolveDefaultAcademyId(parent, AuthProduct.MOBILE)).toBe(sky); // last가 LEFT → 2단계
    const left = await service.buildSession(parent, AuthProduct.MOBILE, sea);
    expect(left.state).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(left.activeAcademy).toMatchObject({ academyId: sea, academyName: '바다학원', role: MemberRole.PARENT, memberStatus: MemberStatus.LEFT });
    expect(left.memberships).toStrictEqual([
      {
        academyId: sky,
        academyName: '하늘학원',
        academyStatus: AcademyStatus.APPROVED,
        memberId: skyMember,
        role: MemberRole.PARENT,
        memberStatus: MemberStatus.ACTIVE,
        selectable: true,
      },
    ]);

    const studentId = await createUser(db, { status: UserStatus.PENDING_CONSENT });
    await createMember(db, studentId, sky, { role: MemberRole.STUDENT });
    const student = (await findSessionUser(db, studentId))!;
    const academyId = await service.resolveDefaultAcademyId(student, AuthProduct.MOBILE);
    expect(academyId).toBe(sky);
    const consent = await service.buildSession(student, AuthProduct.MOBILE, academyId);
    expect(consent.state).toBe(SessionState.CONSENT_PENDING);
    expect(consent.activeAcademy?.role).toBe(MemberRole.STUDENT);
    expect((await service.buildSession(student, AuthProduct.WEB, null)).state).toBe(SessionState.NO_ACADEMY);
  });
});
