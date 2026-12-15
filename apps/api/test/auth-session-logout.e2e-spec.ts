/**
 * 세션 조회·로그아웃 e2e (01-auth 3.4·3.5, 5장 session·logout 행 + 공통 행) — 실제 테스트 DB·운영과 같은 `configureApp()`.
 * 세션 조회는 상태별 행을 만들고 access를 직접 발급해 부른다(aid를 정확히 고르려고). 로그아웃은 실제 로그인으로 받은 토큰·쿠키를 쓴다.
 * 로그인 요청 제한은 앱 메모리라 로그인마다 다른 `X-Forwarded-For`(문서용 주소 203.0.113.x)를 쓴다. 테이블은 테스트마다 비운다.
 */
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  AcademyStatus,
  ApiErrorBodySchema,
  AuthProduct,
  ErrorCode,
  type LoginResponse,
  MemberRole,
  MemberStatus,
  RefreshTransport,
  type SessionResponse,
  SessionRevokeReason,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';
import { DrizzleQueryError, eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { AuthService } from '../src/auth/auth.service.js';
import { PasswordHasher } from '../src/auth/password/password-hasher.js';
import { AccessTokenService } from '../src/auth/tokens/access-token.service.js';
import { generateRefreshToken, hashRefreshToken } from '../src/auth/tokens/refresh-token.js';
import type { Database } from '../src/db/database.js';
import { authSession, refreshToken } from '../src/db/schema/index.js';
import {
  type AcademyFixture,
  createAcademy,
  createMember,
  createSession,
  createUser,
  daysAgo,
  type MemberFixture,
  truncateTestTables,
} from './support/auth-fixtures.js';
import { captureOutput, createTestApp, testAppConfig } from './support/test-app.js';

const PASSWORD = 'Daon!pass-0123';
const COOKIE_RE = /^ad_rt=([A-Za-z0-9_-]{43}); /;
const CLEAR_COOKIE = 'ad_rt=; Path=/api/v1/auth; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Strict';
const CROSS_SITE = { 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' };
const SESSION_KEYS = ['activeAcademy', 'memberships', 'product', 'state', 'user'];
const USER_KEYS = ['id', 'loginId', 'name', 'status', 'systemRole'];
const ACTIVE_KEYS = ['academyId', 'academyName', 'academyStatus', 'appliedAt', 'approvalAckRequired', 'memberId', 'memberStatus', 'reappliedAt', 'rejectReason', 'role'];
const MEMBERSHIP_KEYS = ['academyId', 'academyName', 'academyStatus', 'memberId', 'memberStatus', 'role', 'selectable'];

let ipSeq = 0;
let idSeq = 0;
const nextLoginId = () => `logout_${++idSeq}`;
const keysOf = (value: object) => Object.keys(value).sort();

describe('GET /api/v1/auth/session · POST /api/v1/auth/logout (실제 테스트 DB)', () => {
  let app: INestApplication<App> | undefined;
  let db: Database;
  let tokens: AccessTokenService;
  let hash: string;
  let output: ReturnType<typeof captureOutput>;
  /** 로그 전체에 나오면 안 되는 값 (비밀번호·토큰·해시) */
  const secrets = new Set<string>([PASSWORD]);

  beforeAll(async () => {
    output = captureOutput();
    app = await createTestApp({ config: { trustProxy: 'loopback' } });
    db = app.get<Database>(getDrizzleToken());
    tokens = app.get(AccessTokenService);
    hash = await app.get(PasswordHasher).hash(PASSWORD);
    secrets.add(hash);
  });

  afterAll(async () => {
    output?.restore();
    try {
      if (app) await truncateTestTables(db);
    } finally {
      await app?.close();
    }
  });

  beforeEach(async () => {
    await truncateTestTables(db);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const server = () => app!.getHttpServer();
  /** refresh 원문과 그 해시(DB에 저장되는 값)를 로그 검사 대상에 넣는다 (QA A6b I-1) */
  const addRefreshSecret = (token: string) => secrets.add(token).add(hashRefreshToken(token));
  /** DB에 없는 refresh 형식 토큰 */
  const unknownToken = () => {
    const token = generateRefreshToken();
    addRefreshSecret(token);
    return token;
  };

  /** 상태별 세션 행 + access (aid를 직접 고른다) */
  async function accessFor(userId: number, academyId: number | null, product: AuthProduct = AuthProduct.WEB, now?: Date) {
    const sessionId = await createSession(db, userId, { product });
    const { token } = await tokens.issue({ userId, sessionId, academyId }, now);
    secrets.add(token);
    return { sessionId, token };
  }

  const getSession = (token?: string) => {
    const req = request(server()).get('/api/v1/auth/session');
    return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
  };

  function expectError(res: request.Response, status: number, code: ErrorCode) {
    expect(res.status).toBe(status);
    expect(ApiErrorBodySchema.parse(res.body).code).toBe(code);
  }

  /** 실제 로그인 — 세션 id·access·refresh 원문(BODY면 본문, COOKIE면 Set-Cookie) */
  async function login(transport: RefreshTransport) {
    const loginId = nextLoginId();
    const userId = await createUser(db, { loginId, passwordHash: hash });
    const res = await request(server())
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', `203.0.113.${++ipSeq}`)
      .send({ loginId, password: PASSWORD, product: AuthProduct.WEB, refreshTransport: transport });
    expect(res.status).toBe(200);
    const body = res.body as LoginResponse;
    const cookies = (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    const refresh = body.refreshToken ?? COOKIE_RE.exec(cookies[0] ?? '')?.[1];
    if (refresh === undefined) throw new Error('refresh 원문을 받지 못함');
    secrets.add(body.accessToken);
    addRefreshSecret(refresh);
    return { userId, sessionId: (await tokens.verify(body.accessToken)).sessionId, access: body.accessToken, refresh };
  }

  interface LogoutOptions {
    /** 없으면 본문 없이 보낸다(웹 — QA A1 W-3) */
    body?: unknown;
    cookie?: string;
    bearer?: string;
    headers?: Record<string, string>;
  }

  async function logout(o: LogoutOptions = {}) {
    let req = request(server()).post('/api/v1/auth/logout');
    if (o.cookie !== undefined) req = req.set('Cookie', `ad_rt=${o.cookie}`);
    if (o.bearer !== undefined) req = req.set('Authorization', `Bearer ${o.bearer}`);
    for (const [name, value] of Object.entries(o.headers ?? {})) req = req.set(name, value);
    return 'body' in o ? await req.send(o.body as object) : await req;
  }

  function expectLoggedOut(res: request.Response) {
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(res.headers['set-cookie']).toEqual([CLEAR_COOKIE]);
  }

  const sessionRow = async (id: number) => (await db.select().from(authSession).where(eq(authSession.id, id)))[0]!;
  const expectRevoked = async (id: number) =>
    expect(await sessionRow(id)).toMatchObject({ revokedAt: expect.any(Date), revokeReason: SessionRevokeReason.LOGOUT });
  const expectAlive = async (id: number) => expect(await sessionRow(id)).toMatchObject({ revokedAt: null, revokeReason: null });

  describe('세션 조회 (3.4)', () => {
    it.each<{ state: SessionState; product?: AuthProduct; userStatus?: UserStatus; academy?: AcademyFixture; member: MemberFixture; noAid?: true }>([
      { state: SessionState.CONSENT_PENDING, product: AuthProduct.MOBILE, userStatus: UserStatus.PENDING_CONSENT, member: { role: MemberRole.STUDENT } },
      { state: SessionState.NO_ACADEMY, member: { role: MemberRole.TEACHER }, noAid: true },
      { state: SessionState.MEMBERSHIP_INACTIVE, member: { role: MemberRole.TEACHER, status: MemberStatus.LEFT } },
      { state: SessionState.ACADEMY_SUSPENDED, academy: { status: AcademyStatus.SUSPENDED }, member: { role: MemberRole.CHIEF } },
      { state: SessionState.ACADEMY_REJECTED, academy: { status: AcademyStatus.REJECTED, rejectReason: '서류 미비' }, member: { role: MemberRole.CHIEF } },
      { state: SessionState.ACADEMY_PENDING, academy: { status: AcademyStatus.PENDING }, member: { role: MemberRole.CHIEF } },
      { state: SessionState.MEMBERSHIP_REJECTED, member: { role: MemberRole.TEACHER, status: MemberStatus.REJECTED } },
      { state: SessionState.MEMBERSHIP_PENDING, member: { role: MemberRole.TEACHER, status: MemberStatus.PENDING } },
      { state: SessionState.READY, member: { role: MemberRole.TEACHER } },
    ])('$state → 200 (학원 상태로 막지 않음), 응답 키가 정확히 스키마와 같다', async (t) => {
      const product = t.product ?? AuthProduct.WEB;
      const userId = await createUser(db, { status: t.userStatus });
      const academyId = await createAcademy(db, t.academy);
      await createMember(db, userId, academyId, t.member);
      const res = await getSession((await accessFor(userId, t.noAid ? null : academyId, product)).token);
      expect(res.status).toBe(200);
      const body = res.body as SessionResponse;
      expect(body).toMatchObject({ state: t.state, product });
      expect(keysOf(body)).toEqual(SESSION_KEYS);
      expect(keysOf(body.user)).toEqual(USER_KEYS);
      if (body.activeAcademy !== null) expect(keysOf(body.activeAcademy)).toEqual(ACTIVE_KEYS);
      for (const m of body.memberships) expect(keysOf(m)).toEqual(MEMBERSHIP_KEYS);
      expect(body.activeAcademy === null).toBe(t.noAid === true); // LEFT·REJECTED 소속도 학원명을 준다(L-S6d·L-S6b)
      if (t.state === SessionState.MEMBERSHIP_INACTIVE) expect(body.activeAcademy?.memberStatus).toBe(MemberStatus.LEFT);
    });

    it('반려 학원: 원장에게만 신청 정보(반려 사유·신청·재신청 시각), 같은 학원 강사는 모두 null', async () => {
      const [applied, reapplied] = [daysAgo(5), daysAgo(2)];
      const academyId = await createAcademy(db, { name: '다온수학학원', status: AcademyStatus.REJECTED, rejectReason: '서류 미비', createdAt: applied, reappliedAt: reapplied });
      const chief = await createUser(db, { loginId: 'daon_chief', name: '김다온' });
      const teacher = await createUser(db);
      const chiefMember = await createMember(db, chief, academyId, { role: MemberRole.CHIEF });
      await createMember(db, teacher, academyId, { role: MemberRole.TEACHER });

      const academy = { academyId, academyName: '다온수학학원', academyStatus: AcademyStatus.REJECTED, memberId: chiefMember, role: MemberRole.CHIEF, memberStatus: MemberStatus.ACTIVE };
      const res = await getSession((await accessFor(chief, academyId)).token);
      expect(res.body).toEqual({
        user: { id: chief, loginId: 'daon_chief', name: '김다온', status: UserStatus.ACTIVE, systemRole: SystemRole.USER },
        product: AuthProduct.WEB,
        state: SessionState.ACADEMY_REJECTED,
        activeAcademy: { ...academy, rejectReason: '서류 미비', appliedAt: applied.toISOString(), reappliedAt: reapplied.toISOString(), approvalAckRequired: false },
        memberships: [{ ...academy, selectable: true }],
      });
      const other = (await getSession((await accessFor(teacher, academyId)).token)).body as SessionResponse;
      expect(other.state).toBe(SessionState.ACADEMY_REJECTED);
      expect(other.activeAcademy).toMatchObject({ role: MemberRole.TEACHER, rejectReason: null, appliedAt: null, reappliedAt: null });
      expect(other.memberships).toEqual([expect.objectContaining({ role: MemberRole.TEACHER, selectable: false })]);
    });

    it('토큰의 aid 기준(last_* 아님) · 세션의 제품 역할 소속만 · LEFT·REJECTED 제외 · selectable', async () => {
      const [a, b, c, d, e, f] = [
        await createAcademy(db),
        await createAcademy(db),
        await createAcademy(db),
        await createAcademy(db),
        await createAcademy(db, { status: AcademyStatus.PENDING }),
        await createAcademy(db),
      ];
      const userId = await createUser(db, { lastWebAcademyId: a });
      await createMember(db, userId, a, { role: MemberRole.TEACHER });
      await createMember(db, userId, b, { role: MemberRole.TEACHER, status: MemberStatus.PENDING });
      await createMember(db, userId, c, { role: MemberRole.TEACHER, status: MemberStatus.LEFT });
      await createMember(db, userId, d, { role: MemberRole.PARENT }); // 다른 제품(MOBILE) 역할
      await createMember(db, userId, e, { role: MemberRole.CHIEF });
      await createMember(db, userId, f, { role: MemberRole.TEACHER, status: MemberStatus.REJECTED });

      const body = (await getSession((await accessFor(userId, b)).token)).body as SessionResponse;
      expect(body.state).toBe(SessionState.MEMBERSHIP_PENDING);
      expect(body.activeAcademy?.academyId).toBe(b);
      const listed = body.memberships.map((m) => [m.academyId, m.selectable]).sort(([x], [y]) => Number(x) - Number(y));
      expect(listed).toEqual([[a, true], [b, false], [e, true]]);
    });

    it('남의 학원 id가 aid여도 그 학원 정보가 나오지 않는다 (MEMBERSHIP_INACTIVE, 본인 소속만)', async () => {
      const [mine, others] = [await createAcademy(db), await createAcademy(db, { name: '남의 학원' })];
      const userId = await createUser(db);
      await createMember(db, userId, mine, { role: MemberRole.TEACHER });
      await createMember(db, await createUser(db), others, { role: MemberRole.CHIEF });
      const res = await getSession((await accessFor(userId, others)).token);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ state: SessionState.MEMBERSHIP_INACTIVE, activeAcademy: null, memberships: [{ academyId: mine }] });
      expect(res.text).not.toContain('남의 학원');
    });

    it('토큰 없음·만료·폐기된 세션 → 401', async () => {
      const userId = await createUser(db);
      expectError(await getSession(), 401, ErrorCode.AUTH_REQUIRED);
      expectError(await getSession((await accessFor(userId, null, AuthProduct.WEB, daysAgo(1))).token), 401, ErrorCode.AUTH_TOKEN_EXPIRED);
      const { sessionId, token } = await accessFor(userId, null);
      await db.update(authSession).set({ revokedAt: daysAgo(0), revokeReason: SessionRevokeReason.LOGOUT }).where(eq(authSession.id, sessionId));
      expectError(await getSession(token), 401, ErrorCode.AUTH_SESSION_REVOKED);
    });
  });

  describe('로그아웃 (3.5)', () => {
    it('본문 refreshToken(셸 BODY) → 204·본문 없음·쿠키 삭제, LOGOUT 폐기, 그 access로 세션 조회 401', async () => {
      const s = await login(RefreshTransport.BODY);
      expectLoggedOut(await logout({ body: { refreshToken: s.refresh } }));
      await expectRevoked(s.sessionId);
      expectError(await getSession(s.access), 401, ErrorCode.AUTH_SESSION_REVOKED);
    });

    it('ad_rt 쿠키(웹 COOKIE, 본문 없음) → 폐기', async () => {
      const s = await login(RefreshTransport.COOKIE);
      expectLoggedOut(await logout({ cookie: s.refresh }));
      await expectRevoked(s.sessionId);
    });

    it('Bearer만 — 만료된 access도 그 sid 세션을 폐기한다', async () => {
      const s = await login(RefreshTransport.BODY);
      const expired = (await tokens.issue({ userId: s.userId, sessionId: s.sessionId, academyId: null }, daysAgo(1))).token;
      secrets.add(expired);
      expectError(await getSession(expired), 401, ErrorCode.AUTH_TOKEN_EXPIRED);
      expectLoggedOut(await logout({ bearer: expired }));
      await expectRevoked(s.sessionId);
    });

    it("찾는 순서: 본문 → 쿠키 → Bearer, 처음 찾은 세션 하나만 (refreshToken ''·모르는 토큰은 다음으로)", async () => {
      const [x, y, z] = [await login(RefreshTransport.BODY), await login(RefreshTransport.COOKIE), await login(RefreshTransport.BODY)];
      expectLoggedOut(await logout({ body: { refreshToken: x.refresh }, cookie: y.refresh, bearer: z.access }));
      await expectRevoked(x.sessionId);
      await expectAlive(y.sessionId);
      await expectAlive(z.sessionId);

      for (const refreshToken of ['', unknownToken()]) {
        const [p, q] = [await login(RefreshTransport.COOKIE), await login(RefreshTransport.BODY)];
        expectLoggedOut(await logout({ body: { refreshToken }, cookie: p.refresh, bearer: q.access }));
        await expectRevoked(p.sessionId);
        await expectAlive(q.sessionId);
      }
      expectLoggedOut(await logout({ body: { refreshToken: '' }, cookie: 'not-a-refresh-token', bearer: z.access }));
      await expectRevoked(z.sessionId);
    });

    it('다른 키로 서명한 Bearer(형식이 맞고 살아 있는 세션의 sid) → 204, 그 세션은 그대로 (Gemini #2)', async () => {
      const s = await login(RefreshTransport.BODY);
      const other = new AccessTokenService(testAppConfig({ auth: { jwtAccessSecret: 'e2e-other-signing-key-0123456789abcdef' } }));
      const forged = (await other.issue({ userId: s.userId, sessionId: s.sessionId, academyId: null })).token;
      secrets.add(forged);
      expectLoggedOut(await logout({ bearer: forged }));
      await expectAlive(s.sessionId);
    });

    it('본문이 이미 폐기된 세션의 refresh면 ①에서 멈춘다 — 쿠키의 살아 있는 세션은 폐기하지 않음 (처음 찾은 세션 1개, Gemini #2)', async () => {
      const [old, live] = [await login(RefreshTransport.BODY), await login(RefreshTransport.COOKIE)];
      expectLoggedOut(await logout({ body: { refreshToken: old.refresh } }));
      expectLoggedOut(await logout({ body: { refreshToken: old.refresh }, cookie: live.refresh }));
      await expectRevoked(old.sessionId);
      await expectAlive(live.sessionId);
    });

    it('사용한 refresh여도 그 세션을 폐기한다', async () => {
      const s = await login(RefreshTransport.BODY);
      await db.update(refreshToken).set({ usedAt: daysAgo(0) }).where(eq(refreshToken.tokenHash, hashRefreshToken(s.refresh)));
      expectLoggedOut(await logout({ body: { refreshToken: s.refresh } }));
      await expectRevoked(s.sessionId);
    });

    it('이미 폐기된 세션 → 204, 처음 사유·시각 그대로', async () => {
      const s = await login(RefreshTransport.COOKIE);
      const revokedAt = daysAgo(1);
      await db.update(authSession).set({ revokedAt, revokeReason: SessionRevokeReason.REFRESH_REUSED }).where(eq(authSession.id, s.sessionId));
      expectLoggedOut(await logout({ cookie: s.refresh }));
      expect(await sessionRow(s.sessionId)).toMatchObject({ revokedAt, revokeReason: SessionRevokeReason.REFRESH_REUSED });
    });

    it('빈 요청(본문·쿠키·헤더 없음 — QA A1 W-3)·{}·모르는 토큰·형식 틀린 값 → 모두 204 + 쿠키 삭제, 다른 세션은 그대로', async () => {
      const s = await login(RefreshTransport.COOKIE);
      for (const o of [{}, { body: {} }, { body: { refreshToken: unknownToken() } }, { cookie: unknownToken() }, { cookie: '%%%' }, { bearer: 'not.a.jwt' }]) {
        expectLoggedOut(await logout(o));
      }
      await expectAlive(s.sessionId);
    });

    it('refreshToken이 문자열이 아니면 400 — 검증 파이프에서 끝나 폐기·쿠키 삭제 없음', async () => {
      const s = await login(RefreshTransport.COOKIE);
      const res = await logout({ body: { refreshToken: 123 }, cookie: s.refresh });
      expectError(res, 400, ErrorCode.VALIDATION_FAILED);
      expect(res.headers['set-cookie']).toBeUndefined();
      await expectAlive(s.sessionId);
    });

    it('다른 출처 페이지에서 보낸 로그아웃 → 403 CSRF_REJECTED, 세션 그대로, 쿠키 삭제 없음', async () => {
      const s = await login(RefreshTransport.COOKIE);
      const res = await logout({ cookie: s.refresh, headers: CROSS_SITE });
      expectError(res, 403, ErrorCode.CSRF_REJECTED);
      expect(res.headers['set-cookie']).toBeUndefined();
      await expectAlive(s.sessionId);
    });

    it('폐기 중 DB 오류(5xx)여도 쿠키 삭제 헤더는 나간다 — 오류에 든 해시·access는 로그 검사(맨 끝)가 본다', async () => {
      const s = await login(RefreshTransport.COOKIE);
      // drizzle은 SQL 값(params)과 드라이버 메시지를 오류에 싣는다 → 공통 필터가 errno 등만 남기는지 실제 요청으로 확인
      const cause = Object.assign(new Error(`Deadlock found near '${s.access}'`), { errno: 1213 });
      const error = new DrizzleQueryError('select session_id from refresh_token where token_hash = ?', [hashRefreshToken(s.refresh)], cause);
      vi.spyOn(app!.get(AuthService), 'logout').mockRejectedValueOnce(error);
      const res = await logout({ cookie: s.refresh });
      expectError(res, 500, ErrorCode.INTERNAL_ERROR);
      expect(res.headers['set-cookie']).toEqual([CLEAR_COOKIE]);
    });
  });

  // 위 테스트들이 모두 돈 뒤 (파일 안 순서대로 실행)
  it('로그 전체에 비밀번호·토큰·해시가 없다', () => {
    const text = output.text();
    expect(text.length).toBeGreaterThan(0);
    for (const secret of secrets) expect(text.includes(secret)).toBe(false);
  });
});
