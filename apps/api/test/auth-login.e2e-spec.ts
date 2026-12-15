/**
 * 로그인 e2e (01-auth 3.1, 5장 login 행 + 공통 행) — 실제 테스트 DB·운영과 같은 `configureApp()`.
 * 실패 카운터·throttler는 앱 메모리라 파일 안 테스트끼리 남는다 → 앱을 `trustProxy: 'loopback'`으로 만들고
 * 테스트마다 다른 `X-Forwarded-For`(문서용 주소 203.0.113.x)와 다른 아이디를 쓴다. 테이블은 테스트마다 비운다(id 시작값 분리).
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
  SessionRevokeReason,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { updatePasswordHashIfUnchanged } from '../src/auth/auth.repository.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PasswordHasher } from '../src/auth/password/password-hasher.js';
import { AccessTokenService } from '../src/auth/tokens/access-token.service.js';
import { generateRefreshToken, hashRefreshToken } from '../src/auth/tokens/refresh-token.js';
import type { Database } from '../src/db/database.js';
import { authSession, refreshToken, user } from '../src/db/schema/index.js';
import { createAcademy, createMember, createUser, daysAgo, truncateTestTables } from './support/auth-fixtures.js';
import { captureOutput, createTestApp } from './support/test-app.js';

const PASSWORD = 'Daon!pass-0123';
const WRONG = 'Daon!wrong-0123';
const TTL = { [AuthProduct.WEB]: 604_800, [AuthProduct.MOBILE]: 5_184_000 } as const;
const COOKIE_RE = /^ad_rt=([A-Za-z0-9_-]{43}); Path=\/api\/v1\/auth; Max-Age=(\d+); HttpOnly; Secure; SameSite=Strict$/;

let ipSeq = 0;
const nextIp = () => `203.0.113.${++ipSeq}`;
let idSeq = 0;
const nextLoginId = () => `login_${++idSeq}`;

describe('POST /api/v1/auth/login (실제 테스트 DB)', () => {
  let app: INestApplication<App> | undefined;
  let db: Database;
  let hasher: PasswordHasher;
  let tokens: AccessTokenService;
  let hash: string;
  let output: ReturnType<typeof captureOutput>;
  /** 로그 전체에 나오면 안 되는 값 (비밀번호·토큰·해시) */
  const secrets = new Set<string>([PASSWORD, WRONG]);

  beforeAll(async () => {
    output = captureOutput();
    app = await createTestApp({ config: { trustProxy: 'loopback' } });
    db = app.get<Database>(getDrizzleToken());
    hasher = app.get(PasswordHasher);
    tokens = app.get(AccessTokenService);
    hash = await hasher.hash(PASSWORD);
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

  interface LoginOptions {
    ip?: string;
    cookie?: string;
    headers?: Record<string, string>;
  }

  /** 로그인 요청 — 받은 토큰은 로그 검사 대상에 넣는다 */
  async function login(body: Record<string, unknown>, o: LoginOptions = {}) {
    let req = request(app!.getHttpServer()).post('/api/v1/auth/login').set('X-Forwarded-For', o.ip ?? nextIp());
    if (o.cookie !== undefined) req = req.set('Cookie', `ad_rt=${o.cookie}`);
    for (const [name, value] of Object.entries(o.headers ?? {})) req = req.set(name, value);
    const res = await req.send(body);
    const b = res.body as Partial<LoginResponse>;
    for (const token of [b.accessToken, b.refreshToken, cookieToken(res)]) if (typeof token === 'string') secrets.add(token);
    // refresh는 해시(DB에 저장되는 값)도 로그에 나오면 안 된다 (QA A6b I-1)
    for (const refresh of [b.refreshToken, cookieToken(res)]) if (typeof refresh === 'string') secrets.add(hashRefreshToken(refresh));
    return res;
  }

  const credentials = (loginId: string, o: Record<string, unknown> = {}) => ({
    loginId,
    password: PASSWORD,
    product: AuthProduct.WEB,
    refreshTransport: RefreshTransport.BODY,
    ...o,
  });

  function cookieToken(res: request.Response): string | undefined {
    const header = res.headers['set-cookie'] as unknown as string[] | undefined;
    return header?.map((line) => COOKIE_RE.exec(line)?.[1]).find((v) => v !== undefined);
  }

  function expectError(res: request.Response, status: number, code: ErrorCode) {
    expect(res.status).toBe(status);
    const body = ApiErrorBodySchema.parse(res.body);
    expect(body.code).toBe(code);
    return body;
  }

  function expectRateLimited(res: request.Response) {
    expectError(res, 429, ErrorCode.RATE_LIMITED);
    expect(res.headers['retry-after']).toMatch(/^[1-9][0-9]*$/);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(900);
  }

  const sessionsOf = (userId: number) => db.select().from(authSession).where(eq(authSession.userId, userId));

  it.each([
    [AuthProduct.WEB, RefreshTransport.COOKIE, MemberRole.TEACHER],
    [AuthProduct.WEB, RefreshTransport.BODY, MemberRole.TEACHER],
    [AuthProduct.MOBILE, RefreshTransport.COOKIE, MemberRole.PARENT],
    [AuthProduct.MOBILE, RefreshTransport.BODY, MemberRole.PARENT],
  ])('%s × %s: 응답 키·세션·토큰 행·access 클레임·쿠키', async (product, transport, role) => {
    const academyId = await createAcademy(db, { name: '다온수학학원' });
    const loginId = nextLoginId();
    const userId = await createUser(db, { loginId, name: '김다온', passwordHash: hash });
    const memberId = await createMember(db, userId, academyId, { role });
    const res = await login(credentials(loginId, { product, refreshTransport: transport }));
    expect(res.status).toBe(200);

    const [session] = await sessionsOf(userId);
    expect(session).toMatchObject({ product, refreshTransport: transport, revokedAt: null, revokeReason: null, lastUsedAt: session!.createdAt });
    expect(session!.expiresAt.getTime() - session!.createdAt.getTime()).toBe(TTL[product] * 1000);
    const refresh = transport === RefreshTransport.COOKIE ? cookieToken(res) : (res.body as { refreshToken: string }).refreshToken;
    const [tokenRow] = await db.select().from(refreshToken).where(eq(refreshToken.sessionId, session!.id));
    expect(tokenRow).toMatchObject({ tokenHash: hashRefreshToken(refresh!), expiresAt: session!.expiresAt, usedAt: null });

    const membership = { academyId, academyName: '다온수학학원', academyStatus: AcademyStatus.APPROVED, memberId, role, memberStatus: MemberStatus.ACTIVE };
    expect(res.body).toEqual({
      accessToken: expect.any(String),
      accessTokenExpiresAt: new Date(session!.createdAt.getTime() + 900_000).toISOString(),
      refreshTransport: transport,
      refreshToken: transport === RefreshTransport.COOKIE ? null : refresh,
      refreshTokenExpiresAt: transport === RefreshTransport.COOKIE ? null : session!.expiresAt.toISOString(),
      session: {
        user: { id: userId, loginId, name: '김다온', status: UserStatus.ACTIVE, systemRole: SystemRole.USER },
        product,
        state: SessionState.READY,
        activeAcademy: { ...membership, rejectReason: null, appliedAt: null, reappliedAt: null, approvalAckRequired: false },
        memberships: [{ ...membership, selectable: true }],
      },
    });
    expect(await tokens.verify((res.body as LoginResponse).accessToken)).toEqual({ userId, sessionId: session!.id, academyId });
    if (transport === RefreshTransport.COOKIE) {
      expect(res.headers['set-cookie']).toEqual([`ad_rt=${refresh}; Path=/api/v1/auth; Max-Age=${TTL[product]}; HttpOnly; Secure; SameSite=Strict`]);
    } else {
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('아이디의 대소문자·앞뒤 공백은 무시한다', async () => {
    await createUser(db, { loginId: 'daon_case', passwordHash: hash });
    const res = await login(credentials('  Daon_CASE '));
    expect(res.status).toBe(200);
    expect((res.body as LoginResponse).session.user.loginId).toBe('daon_case');
  });

  it('없는 아이디·틀린 비밀번호·탈퇴 → 같은 401 본문, 없는 아이디도 해시 검증, 세션 없음', async () => {
    const loginId = nextLoginId();
    const withdrawnId = nextLoginId();
    const userId = await createUser(db, { loginId, passwordHash: hash });
    const withdrawn = await createUser(db, { loginId: withdrawnId, passwordHash: hash, status: UserStatus.WITHDRAWN });
    const verify = vi.spyOn(hasher, 'verify');
    const verifyDummy = vi.spyOn(hasher, 'verifyDummy');
    const ip = nextIp();

    const responses = [
      await login(credentials(nextLoginId()), { ip }),
      await login(credentials(loginId, { password: WRONG }), { ip }),
      await login(credentials(withdrawnId), { ip }), // 비밀번호는 맞음
    ];
    const bodies = responses.map((res) => {
      const { requestId: _requestId, ...rest } = expectError(res, 401, ErrorCode.AUTH_INVALID_CREDENTIALS);
      return rest;
    });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
    expect(verifyDummy).toHaveBeenCalledExactlyOnceWith(PASSWORD);
    expect(verify).toHaveBeenCalledTimes(3); // 더미 1 + 틀림 1 + 탈퇴 1
    expect(verify.mock.calls[2]).toEqual([PASSWORD, hash]); // 탈퇴도 저장된 해시로 검증
    expect([...(await sessionsOf(userId)), ...(await sessionsOf(withdrawn))]).toEqual([]);
  });

  it('아이디 5회 실패 뒤에는 맞는 비밀번호도 429 + Retry-After (다른 IP여도), 비밀번호를 확인하지 않음', async () => {
    const loginId = nextLoginId();
    const userId = await createUser(db, { loginId, passwordHash: hash });
    const ip = nextIp();
    for (let i = 0; i < 5; i++) expectError(await login(credentials(loginId, { password: WRONG }), { ip }), 401, ErrorCode.AUTH_INVALID_CREDENTIALS);
    const verify = vi.spyOn(hasher, 'verify');
    expectRateLimited(await login(credentials(loginId), { ip }));
    expectRateLimited(await login(credentials(loginId)));
    expect(verify).not.toHaveBeenCalled();
    expect(await sessionsOf(userId)).toEqual([]);
  });

  it('성공하면 아이디 실패 기록을 지운다 (4회 실패 → 성공 → 다시 4회 실패해도 차단 안 됨)', async () => {
    const loginId = nextLoginId();
    await createUser(db, { loginId, passwordHash: hash });
    const ip = nextIp();
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) expectError(await login(credentials(loginId, { password: WRONG }), { ip }), 401, ErrorCode.AUTH_INVALID_CREDENTIALS);
      expect((await login(credentials(loginId), { ip })).status).toBe(200);
    }
  });

  it('IP 키: 실패 30회면 차단, 성공은 그 요청의 예약만 되돌린다 (29 실패 → 성공 → 30번째 실패 401 → 429)', async () => {
    const loginId = nextLoginId();
    await createUser(db, { loginId, passwordHash: hash });
    const ip = nextIp();
    for (let i = 0; i < 29; i++) expectError(await login(credentials(nextLoginId()), { ip }), 401, ErrorCode.AUTH_INVALID_CREDENTIALS);
    expect((await login(credentials(loginId), { ip })).status).toBe(200);
    expectError(await login(credentials(nextLoginId()), { ip }), 401, ErrorCode.AUTH_INVALID_CREDENTIALS);
    expectRateLimited(await login(credentials(loginId), { ip }));
    expect((await login(credentials(loginId))).status).toBe(200); // 다른 IP는 영향 없음
  });

  it('throttler: IP 1분 60회(검증 실패 요청 포함) → 61번째 429 + Retry-After', async () => {
    const ip = nextIp();
    for (let i = 0; i < 60; i++) expectError(await login({}, { ip }), 400, ErrorCode.VALIDATION_FAILED);
    expectRateLimited(await login(credentials(nextLoginId()), { ip }));
  });

  it.each([
    [AuthProduct.MOBILE, MemberRole.TEACHER],
    [AuthProduct.WEB, MemberRole.PARENT],
  ])('%s 로그인에 다른 제품 역할(%s)만 있으면 NO_ACADEMY, aid null', async (product, role) => {
    const loginId = nextLoginId();
    const userId = await createUser(db, { loginId, passwordHash: hash });
    await createMember(db, userId, await createAcademy(db), { role });
    const res = await login(credentials(loginId, { product }));
    expect(res.status).toBe(200);
    const body = res.body as LoginResponse;
    expect(body.session).toMatchObject({ product, state: SessionState.NO_ACADEMY, activeAcademy: null, memberships: [] });
    expect((await tokens.verify(body.accessToken)).academyId).toBeNull();
  });

  it('보호자 동의 대기 학생: 로그인 성공, MOBILE → CONSENT_PENDING, WEB → NO_ACADEMY, 웹 역할이 있어도 WEB은 CONSENT_PENDING 아님', async () => {
    const studentAcademy = await createAcademy(db);
    const webAcademy = await createAcademy(db);
    const studentId = nextLoginId();
    const both = nextLoginId();
    await createMember(db, await createUser(db, { loginId: studentId, status: UserStatus.PENDING_CONSENT, passwordHash: hash }), studentAcademy, {
      role: MemberRole.STUDENT,
    });
    const bothUser = await createUser(db, { loginId: both, status: UserStatus.PENDING_CONSENT, passwordHash: hash });
    await createMember(db, bothUser, studentAcademy, { role: MemberRole.STUDENT });
    await createMember(db, bothUser, webAcademy, { role: MemberRole.TEACHER });

    const state = async (loginId: string, product: AuthProduct) => {
      const res = await login(credentials(loginId, { product }));
      expect(res.status).toBe(200);
      return (res.body as LoginResponse).session.state;
    };
    expect(await state(studentId, AuthProduct.MOBILE)).toBe(SessionState.CONSENT_PENDING);
    expect(await state(studentId, AuthProduct.WEB)).toBe(SessionState.NO_ACADEMY);
    expect(await state(both, AuthProduct.WEB)).toBe(SessionState.READY);
  });

  it('기본 학원 4단계 (2.5) — access aid·activeAcademy가 같고, last_*는 바꾸지 않는다', async () => {
    const [a, b, c] = [await createAcademy(db), await createAcademy(db), await createAcademy(db)];
    const teacher = { role: MemberRole.TEACHER };
    const pending = { ...teacher, status: MemberStatus.PENDING };
    const cases: { name: string; last: number | null; members: [number, object][]; expected: number | null }[] = [
      // 1. 마지막 학원(소속 대기여도 LEFT·REJECTED가 아니면)
      { name: 'last', last: b, members: [[a, teacher], [b, pending]], expected: b },
      // 2. 마지막 학원이 REJECTED → 승인·재원 중 joined_at 가장 이른 것
      {
        name: 'earliest',
        last: c,
        members: [[a, { ...teacher, joinedAt: daysAgo(5) }], [b, { ...teacher, joinedAt: daysAgo(9) }], [c, { ...teacher, status: MemberStatus.REJECTED }]],
        expected: b,
      },
      // 3. 승인·재원 없음 → LEFT가 아닌 소속 중 created_at 가장 늦은 것
      {
        name: 'latest',
        last: null,
        members: [[a, { ...pending, createdAt: daysAgo(3) }], [b, { ...pending, createdAt: daysAgo(1) }], [c, { ...teacher, status: MemberStatus.LEFT }]],
        expected: b,
      },
      // 4. 없음
      { name: 'none', last: null, members: [[a, { ...teacher, status: MemberStatus.LEFT }]], expected: null },
    ];
    for (const t of cases) {
      const loginId = nextLoginId();
      const userId = await createUser(db, { loginId, passwordHash: hash, lastWebAcademyId: t.last });
      for (const [academyId, o] of t.members) await createMember(db, userId, academyId, o);
      const res = await login(credentials(loginId));
      expect(res.status, t.name).toBe(200);
      const body = res.body as LoginResponse;
      expect(body.session.activeAcademy?.academyId ?? null, t.name).toBe(t.expected);
      expect((await tokens.verify(body.accessToken)).academyId, t.name).toBe(t.expected);
      const [row] = await db.select({ web: user.lastWebAcademyId, mobile: user.lastMobileAcademyId }).from(user).where(eq(user.id, userId));
      expect(row, t.name).toEqual({ web: t.last, mobile: null });
    }
  });

  it('COOKIE 응답 본문에 refresh 토큰이 실리면 500 — 본문에도 Set-Cookie에도 토큰 없음 (QA A6a Y-2)', async () => {
    const leaked = generateRefreshToken();
    secrets.add(leaked).add(hashRefreshToken(leaked));
    const loginId = nextLoginId();
    vi.spyOn(app!.get(AuthService), 'login').mockResolvedValueOnce({
      response: {
        accessToken: 'header.payload.signature',
        accessTokenExpiresAt: '2026-12-14T00:15:00.000Z',
        refreshTransport: RefreshTransport.COOKIE,
        refreshToken: leaked,
        refreshTokenExpiresAt: '2026-12-21T00:00:00.000Z',
        session: {
          user: { id: 6001, loginId, name: '김다온', status: UserStatus.ACTIVE, systemRole: SystemRole.USER },
          product: AuthProduct.WEB,
          state: SessionState.NO_ACADEMY,
          activeAcademy: null,
          memberships: [],
        },
      } as unknown as LoginResponse,
      cookie: { token: leaked, maxAgeSeconds: TTL.WEB },
    });
    const res = await login(credentials(loginId, { refreshTransport: RefreshTransport.COOKIE }));
    expectError(res, 500, ErrorCode.INTERNAL_ERROR);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.text).not.toContain(leaked);
  });

  it('이미 다른 사유(REFRESH_REUSED)로 폐기된 세션의 ad_rt로 로그인 → 200, 그 세션의 사유·시각은 그대로 (QA A6a Y-1)', async () => {
    const loginId = nextLoginId();
    await createUser(db, { loginId, passwordHash: hash });
    const first = await login(credentials(loginId, { refreshTransport: RefreshTransport.COOKIE }));
    const { sessionId } = await tokens.verify((first.body as LoginResponse).accessToken);
    const revokedAt = daysAgo(1);
    await db.update(authSession).set({ revokedAt, revokeReason: SessionRevokeReason.REFRESH_REUSED }).where(eq(authSession.id, sessionId));

    const res = await login(credentials(loginId, { refreshTransport: RefreshTransport.COOKIE }), { cookie: cookieToken(first) });
    expect(res.status).toBe(200);
    const [row] = await db.select().from(authSession).where(eq(authSession.id, sessionId));
    expect(row).toMatchObject({ revokedAt, revokeReason: SessionRevokeReason.REFRESH_REUSED });
  });

  it('요청의 ad_rt 세션을 LOGOUT으로 폐기하고 새 세션을 만든다, 형식이 틀린 쿠키는 무시', async () => {
    const loginId = nextLoginId();
    const userId = await createUser(db, { loginId, passwordHash: hash });
    const cookieLogin = (cookie?: string) => login(credentials(loginId, { refreshTransport: RefreshTransport.COOKIE }), { cookie });
    const first = await cookieLogin();
    const second = await cookieLogin(cookieToken(first));
    expect(second.status).toBe(200);
    expect((await cookieLogin('not-a-refresh-token')).status).toBe(200);

    const sid = async (res: request.Response) => (await tokens.verify((res.body as LoginResponse).accessToken)).sessionId;
    const rows = new Map((await sessionsOf(userId)).map((s) => [s.id, s]));
    expect(rows.size).toBe(3);
    expect(rows.get(await sid(first))).toMatchObject({ revokedAt: expect.any(Date), revokeReason: SessionRevokeReason.LOGOUT });
    expect(rows.get(await sid(second))).toMatchObject({ revokedAt: null, revokeReason: null });
  });

  it('다른 출처 페이지에서 보낸 로그인 → 403 CSRF_REJECTED, 세션 없음', async () => {
    const loginId = nextLoginId();
    const userId = await createUser(db, { loginId, passwordHash: hash });
    const res = await login(credentials(loginId), { headers: { 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' } });
    expectError(res, 403, ErrorCode.CSRF_REJECTED);
    expect(await sessionsOf(userId)).toEqual([]);
  });

  it('약한 해시는 로그인 성공 때 지금 파라미터로 교체한다', async () => {
    const weak = await new PasswordHasher({ memoryKiB: 1024, passes: 1, parallelism: 1 }).hash(PASSWORD);
    const loginId = nextLoginId();
    const userId = await createUser(db, { loginId, passwordHash: weak });
    expect((await login(credentials(loginId))).status).toBe(200);
    const [row] = await db.select({ passwordHash: user.passwordHash }).from(user).where(eq(user.id, userId));
    secrets.add(weak).add(row!.passwordHash);
    expect(row!.passwordHash).not.toBe(weak);
    expect(hasher.needsRehash(row!.passwordHash)).toBe(false);
    expect(await hasher.verify(PASSWORD, row!.passwordHash)).toBe(true);
  });

  it('재해시 교체는 저장 해시가 옛 해시와 정확히 같을 때만 — 그사이 바뀌었거나 대소문자만 달라도 그대로 (QA A6a Y-1)', async () => {
    const userId = await createUser(db, { loginId: nextLoginId(), passwordHash: hash });
    const changed = await hasher.hash(WRONG); // 검증과 교체 사이에 비밀번호가 바뀐 상황
    secrets.add(changed);
    await db.update(user).set({ passwordHash: changed }).where(eq(user.id, userId));
    const stored = async () => (await db.select({ h: user.passwordHash }).from(user).where(eq(user.id, userId)))[0]!.h;
    const swapCase = (v: string) => v.replace(/[A-Za-z]/g, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));

    await updatePasswordHashIfUnchanged(db, userId, hash, 'replaced-hash');
    expect(await stored()).toBe(changed);
    await updatePasswordHashIfUnchanged(db, userId, swapCase(changed), 'replaced-hash'); // 기본 콜레이션이면 같다고 봄 → COLLATE utf8mb4_bin
    expect(await stored()).toBe(changed);
    await updatePasswordHashIfUnchanged(db, userId, changed, 'replaced-hash'); // 대조군
    expect(await stored()).toBe('replaced-hash');
  });

  it('비밀번호는 trim하지 않는다 — 앞뒤 공백까지 같은 값만 성공', async () => {
    const spaced = '  Daon pass 0123  ';
    secrets.add(spaced).add(spaced.trim());
    const loginId = nextLoginId();
    await createUser(db, { loginId, passwordHash: await hasher.hash(spaced) });
    const ip = nextIp();
    expect((await login(credentials(loginId, { password: spaced }), { ip })).status).toBe(200);
    expectError(await login(credentials(loginId, { password: spaced.trim() }), { ip }), 401, ErrorCode.AUTH_INVALID_CREDENTIALS);
  });

  // 위 테스트들이 모두 돈 뒤 (파일 안 순서대로 실행)
  it('로그 전체에 비밀번호·토큰·해시가 없다', () => {
    const text = output.text();
    expect(text.length).toBeGreaterThan(0);
    for (const secret of secrets) expect(text.includes(secret)).toBe(false);
  });
});
