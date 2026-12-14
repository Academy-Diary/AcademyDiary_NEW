/**
 * 가드 (1-1 A5, 01-auth 4.4) — 실제 테스트 DB + 테스트 전용 컨트롤러(`GuardTestController`, 컨텍스트를 그대로 돌려줌).
 * 학원 경계(CLAUDE.md 필수): 소속 없는 다른 학원 id를 aid로 넣은 토큰 → 403 `MEMBERSHIP_INACTIVE`.
 * 테이블마다 id 시작값이 달라(`truncateTestTables`) 컨텍스트의 memberId·academyId를 잘못 꺼내면 드러난다.
 */
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { AcademyStatus, AuthProduct, MemberRole, MemberStatus, SystemRole, UserStatus } from '@academy/shared';
import { eq } from 'drizzle-orm';
import { SignJWT, UnsecuredJWT } from 'jose';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER, AccessTokenService } from '../src/auth/tokens/access-token.service.js';
import type { Database } from '../src/db/database.js';
import { academy, user } from '../src/db/schema/index.js';
import { createAcademy, createMember, createSession, createUser, daysAgo, type SessionFixture, truncateTestTables } from './support/auth-fixtures.js';
import { createTestApp, TEST_JWT_ACCESS_SECRET } from './support/test-app.js';

const MISSING_ID = 999_999; // 어느 테이블의 id 범위에도 들지 않는 id

describe('가드 (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let db: Database;
  let tokens: AccessTokenService;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    tokens = app.get(AccessTokenService);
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

  const call = (path: string, token?: string, scheme = 'Bearer') => {
    const req = request(app!.getHttpServer()).get(`/api/v1/__test/auth/${path}`);
    return token === undefined ? req : req.set('Authorization', `${scheme} ${token}`);
  };
  /** 세션을 만들고 그 세션의 access 토큰 */
  const tokenFor = async (userId: number, academyId: number | null, session: SessionFixture = {}) =>
    (await tokens.issue({ userId, sessionId: await createSession(db, userId, session), academyId })).token;
  const expectError = (res: request.Response, status: number, code: string) => {
    expect({ status: res.status, code: (res.body as { code?: string }).code }).toEqual({ status, code });
  };

  describe('AuthGuard', () => {
    it('통과: 컨텍스트는 세션의 제품·DB 상태, aid는 확인 전 토큰 값 그대로(tokenAcademyId — academyId 키 없음)', async () => {
      const userId = await createUser(db, { status: UserStatus.PENDING_CONSENT });
      const sessionId = await createSession(db, userId, { product: AuthProduct.MOBILE });
      const { token } = await tokens.issue({ userId, sessionId, academyId: MISSING_ID });
      const res = await call('me', token).expect(200);
      expect(res.body).toEqual({ userId, sessionId, tokenAcademyId: MISSING_ID, product: 'MOBILE', userStatus: 'PENDING_CONSENT', systemRole: 'USER' });
    });

    it('헤더 없음·Basic → AUTH_REQUIRED, 만료 → AUTH_TOKEN_EXPIRED, 다른 키·alg none·typ·iss·aud → AUTH_TOKEN_INVALID', async () => {
      const userId = await createUser(db);
      const sessionId = await createSession(db, userId);
      expectError(await call('me'), 401, 'AUTH_REQUIRED');
      expectError(await call('me', (await tokens.issue({ userId, sessionId, academyId: null })).token, 'Basic'), 401, 'AUTH_REQUIRED');
      const expired = await tokens.issue({ userId, sessionId, academyId: null }, new Date(Date.now() - 3_600_000));
      expectError(await call('me', expired.token), 401, 'AUTH_TOKEN_EXPIRED');

      const now = Math.floor(Date.now() / 1000);
      const claims = { sub: String(userId), sid: String(sessionId), aid: null, typ: 'access', iss: ACCESS_TOKEN_ISSUER, aud: ACCESS_TOKEN_AUDIENCE, iat: now, exp: now + 600 };
      const sign = (o: object = {}, secret = TEST_JWT_ACCESS_SECRET) =>
        new SignJWT({ ...claims, ...o }).setProtectedHeader({ alg: 'HS256' }).sign(new TextEncoder().encode(secret));
      await call('me', await sign()).expect(200); // 대조군: 같은 모양·같은 키
      const invalid = [
        await sign({}, 'another-jwt-secret-for-e2e-0123456789abcdef'),
        new UnsecuredJWT(claims).encode(),
        await sign({ typ: 'refresh' }),
        await sign({ iss: 'someone-else' }),
        await sign({ aud: 'other-api' }),
      ];
      for (const token of invalid) expectError(await call('me', token), 401, 'AUTH_TOKEN_INVALID');
    });

    it('폐기·만료 세션, 탈퇴, sub 불일치(남의 세션 id), 없는 세션 → 401 AUTH_SESSION_REVOKED', async () => {
      const userId = await createUser(db);
      const other = await createUser(db);
      const withdrawn = await createUser(db, { status: UserStatus.WITHDRAWN });
      const othersSession = await createSession(db, other);
      const cases = [
        await tokenFor(userId, null, { revokedAt: daysAgo(0) }),
        await tokenFor(userId, null, { expiresAt: daysAgo(1) }),
        await tokenFor(withdrawn, null),
        (await tokens.issue({ userId, sessionId: othersSession, academyId: null })).token,
        (await tokens.issue({ userId, sessionId: MISSING_ID, academyId: null })).token,
      ];
      for (const token of cases) expectError(await call('me', token), 401, 'AUTH_SESSION_REVOKED');
    });

    it('탈퇴 사용자는 학원·운영자 경로에서도 401 (학원 가드까지 가지 않음 — QA A4 I-3)', async () => {
      const academyId = await createAcademy(db);
      const userId = await createUser(db, { status: UserStatus.WITHDRAWN, systemRole: SystemRole.ADMIN });
      await createMember(db, userId, academyId, { role: MemberRole.CHIEF });
      expectError(await call('teacher', await tokenFor(userId, academyId)), 401, 'AUTH_SESSION_REVOKED');
      expectError(await call('admin', await tokenFor(userId, null)), 401, 'AUTH_SESSION_REVOKED');
    });
  });

  describe('AcademyGuard', () => {
    it('학원·소속 상태 → 2.4 순서의 403 (겹치면 앞 순서)', async () => {
      const reviewer = await createUser(db, { systemRole: SystemRole.ADMIN });
      const rows: [AcademyStatus, MemberStatus, string][] = [
        [AcademyStatus.SUSPENDED, MemberStatus.ACTIVE, 'ACADEMY_SUSPENDED'],
        [AcademyStatus.REJECTED, MemberStatus.ACTIVE, 'ACADEMY_REJECTED'],
        [AcademyStatus.PENDING, MemberStatus.ACTIVE, 'ACADEMY_PENDING'],
        [AcademyStatus.APPROVED, MemberStatus.REJECTED, 'MEMBERSHIP_REJECTED'],
        [AcademyStatus.APPROVED, MemberStatus.PENDING, 'MEMBERSHIP_PENDING'],
        [AcademyStatus.APPROVED, MemberStatus.LEFT, 'MEMBERSHIP_INACTIVE'],
        [AcademyStatus.SUSPENDED, MemberStatus.PENDING, 'ACADEMY_SUSPENDED'],
        [AcademyStatus.PENDING, MemberStatus.LEFT, 'MEMBERSHIP_INACTIVE'],
      ];
      for (const [status, memberStatus, code] of rows) {
        const academyId = await createAcademy(db, { status, reviewedByUserId: reviewer });
        const userId = await createUser(db);
        await createMember(db, userId, academyId, { role: MemberRole.TEACHER, status: memberStatus });
        expectError(await call('teacher', await tokenFor(userId, academyId)), 403, code);
      }
    });

    it('aid 없음 → ACADEMY_NOT_SELECTED, 동의 대기 학생: MOBILE은 CONSENT_PENDING이 먼저, WEB은 건너뜀', async () => {
      const academyId = await createAcademy(db);
      const student = await createUser(db, { status: UserStatus.PENDING_CONSENT });
      await createMember(db, student, academyId, { role: MemberRole.STUDENT });
      const mobile = { product: AuthProduct.MOBILE };
      expectError(await call('teacher', await tokenFor(await createUser(db), null)), 403, 'ACADEMY_NOT_SELECTED');
      expectError(await call('family', await tokenFor(student, null, mobile)), 403, 'CONSENT_PENDING');
      expectError(await call('family', await tokenFor(student, academyId, mobile)), 403, 'CONSENT_PENDING');
      expectError(await call('teacher', await tokenFor(student, null)), 403, 'ACADEMY_NOT_SELECTED');
      expectError(await call('family', await tokenFor(student, academyId)), 403, 'MEMBERSHIP_INACTIVE');
    });

    it('학원 경계: 소속 없는 다른 학원·없는 학원·다른 제품 역할 → 403 MEMBERSHIP_INACTIVE', async () => {
      const mine = await createAcademy(db);
      const theirs = await createAcademy(db);
      const family = await createAcademy(db);
      const userId = await createUser(db);
      await createMember(db, userId, mine, { role: MemberRole.CHIEF });
      await createMember(db, userId, family, { role: MemberRole.PARENT });
      await createMember(db, await createUser(db), theirs, { role: MemberRole.CHIEF });
      for (const route of ['teacher', 'chief']) {
        expectError(await call(route, await tokenFor(userId, theirs)), 403, 'MEMBERSHIP_INACTIVE');
        expectError(await call(route, await tokenFor(userId, MISSING_ID)), 403, 'MEMBERSHIP_INACTIVE');
      }
      expectError(await call('family', await tokenFor(userId, family)), 403, 'MEMBERSHIP_INACTIVE'); // WEB 세션의 학부모 소속
      await call('chief', await tokenFor(userId, mine)).expect(200);
      await call('family', await tokenFor(userId, family, { product: AuthProduct.MOBILE })).expect(200);
    });

    it('역할: 원장 → 강사 경로 통과(컨텍스트 = DB의 소속), 강사 → 원장 경로·학부모 → 강사 경로 403 FORBIDDEN', async () => {
      const academyId = await createAcademy(db);
      const [chief, teacher, parent] = [await createUser(db), await createUser(db), await createUser(db)];
      const memberId = await createMember(db, chief, academyId, { role: MemberRole.CHIEF });
      await createMember(db, teacher, academyId, { role: MemberRole.TEACHER });
      await createMember(db, parent, academyId, { role: MemberRole.PARENT });
      const res = await call('teacher', await tokenFor(chief, academyId)).expect(200);
      expect(res.body).toMatchObject({ userId: chief, tokenAcademyId: academyId, academyId, memberId, role: 'CHIEF', product: 'WEB' });
      expectError(await call('chief', await tokenFor(teacher, academyId)), 403, 'FORBIDDEN');
      expectError(await call('teacher', await tokenFor(parent, academyId, { product: AuthProduct.MOBILE })), 403, 'FORBIDDEN');
    });

    it('매 요청 DB 확인: 학원이 정지되면 같은 토큰도 다음 요청부터 403', async () => {
      const academyId = await createAcademy(db);
      const userId = await createUser(db);
      await createMember(db, userId, academyId);
      const token = await tokenFor(userId, academyId);
      await call('teacher', token).expect(200);
      await db.update(academy).set({ status: AcademyStatus.SUSPENDED }).where(eq(academy.id, academyId));
      expectError(await call('teacher', token), 403, 'ACADEMY_SUSPENDED');
    });

    it('@AllowAcademyStates: 원장의 대기·반려 학원 통과, 정지·다른 역할·뒤 순서 막힘은 403', async () => {
      const pending = await createAcademy(db, { status: AcademyStatus.PENDING });
      const rejected = await createAcademy(db, { status: AcademyStatus.REJECTED });
      const suspended = await createAcademy(db, { status: AcademyStatus.SUSPENDED });
      const chief = await createUser(db);
      for (const academyId of [pending, rejected, suspended]) await createMember(db, chief, academyId, { role: MemberRole.CHIEF });
      await call('chief-status', await tokenFor(chief, pending)).expect(200);
      await call('chief-status', await tokenFor(chief, rejected)).expect(200);
      expectError(await call('chief-status', await tokenFor(chief, suspended)), 403, 'ACADEMY_SUSPENDED');
      expectError(await call('chief', await tokenFor(chief, pending)), 403, 'ACADEMY_PENDING'); // 허용 없는 경로

      const teacher = await createUser(db);
      await createMember(db, teacher, pending, { role: MemberRole.TEACHER });
      expectError(await call('chief-status', await tokenFor(teacher, pending)), 403, 'FORBIDDEN');
      const waiting = await createUser(db);
      await createMember(db, waiting, rejected, { role: MemberRole.CHIEF, status: MemberStatus.PENDING });
      expectError(await call('chief-status', await tokenFor(waiting, rejected)), 403, 'MEMBERSHIP_PENDING');
    });
  });

  describe('AdminGuard', () => {
    it('USER → 403 FORBIDDEN, ADMIN은 학원 없이 통과, 권한 회수는 다음 요청부터(DB 값)', async () => {
      const admin = await createUser(db, { systemRole: SystemRole.ADMIN });
      expectError(await call('admin', await tokenFor(await createUser(db), null)), 403, 'FORBIDDEN');
      const token = await tokenFor(admin, null);
      await call('admin', token).expect(200);
      await db.update(user).set({ systemRole: SystemRole.USER }).where(eq(user.id, admin));
      expectError(await call('admin', token), 403, 'FORBIDDEN');
    });
  });
});
