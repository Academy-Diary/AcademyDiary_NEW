import { Logger } from '@nestjs/common';
import {
  AuthProduct,
  ErrorCode,
  type LoginRequest,
  LoginResponseSchema,
  RefreshTransport,
  type SessionResponse,
  SessionRevokeReason,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';

import { AppException } from '../common/errors/app-exception.js';
import type { AppConfig } from '../config/app-config.js';
import type { Database } from '../db/database.js';
import {
  findLoginUser,
  findSessionIdByRefreshTokenHash,
  insertSessionWithToken,
  type LoginUserRecord,
  revokeSession,
  updatePasswordHashIfUnchanged,
} from './auth.repository.js';
import { AuthService, type LoginClient, LoginRateLimitedException } from './auth.service.js';
import { PasswordHashFormatError, type PasswordHasher } from './password/password-hasher.js';
import { MemoryLoginFailureLimiter } from './rate-limit/login-failure-limiter.js';
import type { SessionService } from './session/session.service.js';
import { AccessTokenService } from './tokens/access-token.service.js';
import { generateRefreshToken, hashRefreshToken } from './tokens/refresh-token.js';

vi.mock('./auth.repository.js', () => ({
  findLoginUser: vi.fn(),
  findSessionIdByRefreshTokenHash: vi.fn(),
  insertSessionWithToken: vi.fn(),
  revokeSession: vi.fn(),
  updatePasswordHashIfUnchanged: vi.fn(),
}));
const repo = {
  findUser: vi.mocked(findLoginUser),
  findByHash: vi.mocked(findSessionIdByRefreshTokenHash),
  insert: vi.mocked(insertSessionWithToken),
  revoke: vi.mocked(revokeSession),
  rehash: vi.mocked(updatePasswordHashIfUnchanged),
};

const NOW = new Date('2026-12-14T03:04:05.678Z');
const NOW_S = new Date('2026-12-14T03:04:05.000Z');
const TX = { tag: 'tx' };
const TTL = { [AuthProduct.WEB]: 604_800, [AuthProduct.MOBILE]: 5_184_000 };
const config = {
  auth: { jwtAccessSecret: 'unit-test-secret-0123456789abcdef0123', accessTokenTtlSeconds: 900, refreshTokenTtlSeconds: TTL },
} as unknown as AppConfig;

const USER: LoginUserRecord = {
  id: 6001,
  loginId: 'daon_chief',
  name: '김다온',
  status: UserStatus.ACTIVE,
  systemRole: SystemRole.USER,
  lastWebAcademyId: null,
  lastMobileAcademyId: null,
  passwordHash: '$argon2id$stored',
};
const SESSION: SessionResponse = {
  user: { id: 6001, loginId: 'daon_chief', name: '김다온', status: UserStatus.ACTIVE, systemRole: SystemRole.USER },
  product: AuthProduct.WEB,
  state: SessionState.NO_ACADEMY,
  activeAcademy: null,
  memberships: [],
};
const input = (o: Partial<LoginRequest> = {}): LoginRequest => ({
  loginId: 'daon_chief',
  password: 'secret1234',
  product: AuthProduct.WEB,
  refreshTransport: RefreshTransport.BODY,
  ...o,
});
const CLIENT: LoginClient = { ip: '203.0.113.5', refreshCookie: undefined };

function setup() {
  const transaction = vi.fn((fn: (tx: unknown) => unknown) => fn(TX));
  const db = { transaction } as unknown as Database;
  const hasher = {
    verify: vi.fn().mockResolvedValue(true),
    verifyDummy: vi.fn().mockResolvedValue(false),
    needsRehash: vi.fn().mockReturnValue(false),
    hash: vi.fn().mockResolvedValue('$argon2id$new'),
  };
  const limiter = new MemoryLoginFailureLimiter();
  const spies = {
    acquire: vi.spyOn(limiter, 'acquire'),
    reset: vi.spyOn(limiter, 'reset'),
    release: vi.spyOn(limiter, 'release'),
  };
  const tokens = new AccessTokenService(config);
  const sessions = { resolveLoginSession: vi.fn().mockResolvedValue({ academyId: 3, session: SESSION }) };
  const service = new AuthService(db, hasher as unknown as PasswordHasher, limiter, tokens, sessions as unknown as SessionService, config);
  return { service, transaction, hasher, limiter: spies, tokens, sessions };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(() => null, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppException);
  return (error as AppException).code;
}

describe('AuthService.login (01-auth 3.1)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    for (const mock of Object.values(repo)) mock.mockReset();
    repo.findUser.mockResolvedValue(USER);
    repo.insert.mockResolvedValue(3001);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('③ acquire는 항상 [아이디, IP] 두 키 — IP를 모르면 unknown 키 (A3 L1-3)', async () => {
    const { service, limiter } = setup();
    await service.login(input(), CLIENT);
    await service.login(input(), { ip: undefined, refreshCookie: undefined });
    expect(limiter.acquire.mock.calls.map(([keys]) => keys.map((k) => k.id))).toEqual([
      ['login:id:daon_chief', 'login:ip:203.0.113.5'],
      ['login:id:daon_chief', 'login:ip:unknown'],
    ]);
  });

  it('③ 차단 중이면 사용자 조회·비밀번호 확인 없이 429 + 남은 초', async () => {
    const { service, limiter, hasher } = setup();
    limiter.acquire.mockResolvedValueOnce({ blocked: true, retryAfterSeconds: 42 });
    const error = await service.login(input(), CLIENT).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LoginRateLimitedException);
    expect(error).toMatchObject({ code: ErrorCode.RATE_LIMITED, retryAfterSeconds: 42 });
    expect(repo.findUser).not.toHaveBeenCalled();
    expect(hasher.verify).not.toHaveBeenCalled();
    expect(hasher.verifyDummy).not.toHaveBeenCalled();
  });

  it('④⑤ 없는 아이디는 더미 해시로 검증, 틀린 비밀번호·탈퇴는 해시 검증 후 — 모두 같은 401, 실패 기록을 되돌리지 않음 (A3 R1-3)', async () => {
    const { service, hasher, limiter } = setup();
    repo.findUser.mockResolvedValueOnce(null);
    expect(await codeOf(service.login(input(), CLIENT))).toBe(ErrorCode.AUTH_INVALID_CREDENTIALS);
    expect(hasher.verifyDummy).toHaveBeenCalledExactlyOnceWith('secret1234');
    expect(repo.findUser).toHaveBeenCalledWith(expect.anything(), 'daon_chief');

    hasher.verify.mockResolvedValueOnce(false);
    expect(await codeOf(service.login(input(), CLIENT))).toBe(ErrorCode.AUTH_INVALID_CREDENTIALS);
    repo.findUser.mockResolvedValueOnce({ ...USER, status: UserStatus.WITHDRAWN });
    expect(await codeOf(service.login(input(), CLIENT))).toBe(ErrorCode.AUTH_INVALID_CREDENTIALS);
    expect(hasher.verify).toHaveBeenCalledTimes(2); // 탈퇴도 비밀번호를 확인한다 (시간 차이 없게)

    expect(limiter.reset).not.toHaveBeenCalled();
    expect(limiter.release).not.toHaveBeenCalled();
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it('④ 없는 아이디: 더미 해시 검증이 끝나기 전에는 401을 내지 않는다(응답 시간으로 계정 존재가 드러나지 않게 — QA A6a I-1)', async () => {
    const { service, hasher } = setup();
    repo.findUser.mockResolvedValueOnce(null);
    let finishDummy!: () => void;
    hasher.verifyDummy.mockReturnValueOnce(new Promise<false>((resolve) => (finishDummy = () => resolve(false))));
    let settled = false;
    const outcome = service.login(input(), CLIENT).then(
      () => 'resolved',
      (error: unknown) => error,
    );
    void outcome.finally(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(hasher.verifyDummy).toHaveBeenCalledOnce();
    expect(settled).toBe(false);
    finishDummy();
    expect(await outcome).toMatchObject({ code: ErrorCode.AUTH_INVALID_CREDENTIALS });
  });

  it('아이디 5회 실패 뒤에는 맞는 비밀번호도 429 — 비밀번호 확인은 5번뿐', async () => {
    const { service, hasher } = setup();
    hasher.verify.mockResolvedValue(false);
    for (let i = 0; i < 5; i++) expect(await codeOf(service.login(input(), CLIENT))).toBe(ErrorCode.AUTH_INVALID_CREDENTIALS);
    hasher.verify.mockResolvedValue(true);
    await expect(service.login(input(), CLIENT)).rejects.toBeInstanceOf(LoginRateLimitedException);
    expect(hasher.verify).toHaveBeenCalledTimes(5);
  });

  it('⑥ 성공: 비밀번호 확인 뒤 아이디 reset + IP release(이번 예약) (A3 L1-2)', async () => {
    const { service, hasher, limiter } = setup();
    await service.login(input(), CLIENT);
    const { reservation } = (await limiter.acquire.mock.results[0]!.value) as { reservation: unknown };
    expect(limiter.reset).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'login:id:daon_chief' }));
    expect(limiter.release).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'login:ip:203.0.113.5' }), reservation);
    expect(hasher.verify.mock.invocationCallOrder[0]!).toBeLessThan(limiter.reset.mock.invocationCallOrder[0]!);
  });

  it('⑧⑨⑩ BODY: 세션+토큰 INSERT·기본 학원·세션을 한 트랜잭션에서, access aid = 기본 학원, 응답에 원문·만료', async () => {
    const { service, transaction, sessions, tokens } = setup();
    const { response, cookie } = await service.login(input({ product: AuthProduct.MOBILE }), CLIENT);
    expect(cookie).toBeNull();
    expect(LoginResponseSchema.parse(response)).toEqual(response);
    if (response.refreshTransport !== RefreshTransport.BODY) throw new Error('BODY 응답이어야 함');

    const expiresAt = new Date(NOW_S.getTime() + TTL.MOBILE * 1000);
    expect(transaction).toHaveBeenCalledOnce();
    expect(repo.insert).toHaveBeenCalledExactlyOnceWith(TX, {
      userId: 6001,
      product: AuthProduct.MOBILE,
      refreshTransport: RefreshTransport.BODY,
      now: NOW_S,
      expiresAt,
      tokenHash: hashRefreshToken(response.refreshToken),
    });
    expect(sessions.resolveLoginSession).toHaveBeenCalledExactlyOnceWith(USER, AuthProduct.MOBILE, TX);
    expect(response.refreshTokenExpiresAt).toBe(expiresAt.toISOString());
    expect(response.session).toBe(SESSION);
    expect(await tokens.verify(response.accessToken, NOW_S)).toEqual({ userId: 6001, sessionId: 3001, academyId: 3 });
    expect(response.accessTokenExpiresAt).toBe(new Date(NOW_S.getTime() + 900_000).toISOString());
  });

  it('⑩ COOKIE: 본문 refresh 필드는 null, 원문·웹 수명(초)은 쿠키로', async () => {
    const { service } = setup();
    const { response, cookie } = await service.login(input({ refreshTransport: RefreshTransport.COOKIE }), CLIENT);
    expect(response).toMatchObject({ refreshTransport: RefreshTransport.COOKIE, refreshToken: null, refreshTokenExpiresAt: null });
    expect(cookie).toEqual({ token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), maxAgeSeconds: TTL.WEB });
    expect(repo.insert.mock.calls[0]![1].tokenHash).toBe(hashRefreshToken(cookie!.token));
  });

  it('⑥ 약한 해시면 밖에서 새로 계산하고 트랜잭션 안에서 옛 해시 조건으로 교체, 아니면 교체 없음', async () => {
    const { service, hasher } = setup();
    await service.login(input(), CLIENT);
    expect(repo.rehash).not.toHaveBeenCalled();

    hasher.needsRehash.mockReturnValueOnce(true);
    await service.login(input(), CLIENT);
    expect(hasher.hash).toHaveBeenCalledExactlyOnceWith('secret1234');
    expect(repo.rehash).toHaveBeenCalledExactlyOnceWith(TX, 6001, '$argon2id$stored', '$argon2id$new');
  });

  it('⑦ ad_rt: 형식이 틀리면 DB 조회 없음, 맞으면 찾아 LOGOUT 폐기, 오류는 토큰 없는 경고 로그만 남기고 로그인 계속', async () => {
    const { service } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.login(input(), { ...CLIENT, refreshCookie: 'not-a-token' });
    expect(repo.findByHash).not.toHaveBeenCalled();

    const old = generateRefreshToken();
    repo.findByHash.mockResolvedValueOnce(77).mockResolvedValueOnce(null);
    await service.login(input(), { ...CLIENT, refreshCookie: old });
    expect(repo.findByHash).toHaveBeenCalledWith(expect.anything(), hashRefreshToken(old));
    expect(repo.revoke).toHaveBeenCalledExactlyOnceWith(expect.anything(), 77, SessionRevokeReason.LOGOUT, NOW_S);
    await service.login(input(), { ...CLIENT, refreshCookie: old }); // 못 찾음 → 폐기 없음
    expect(repo.revoke).toHaveBeenCalledOnce();

    repo.findByHash.mockRejectedValueOnce(new Error(`db down ${old}`));
    await expect(service.login(input(), { ...CLIENT, refreshCookie: old })).resolves.toBeDefined();
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(old);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(hashRefreshToken(old));
  });

  it('DB 오류: 비밀번호 확인 전이면 예약이 실패로 남고(닫힌 쪽), 확인 뒤면 카운터는 이미 되돌린 채 그대로 올라간다(500)', async () => {
    const { service, limiter } = setup();
    repo.findUser.mockRejectedValueOnce(new Error('select failed'));
    await expect(service.login(input(), CLIENT)).rejects.toThrow('select failed');
    expect(limiter.reset).not.toHaveBeenCalled();
    expect(limiter.release).not.toHaveBeenCalled();

    repo.insert.mockRejectedValueOnce(new Error('insert failed'));
    await expect(service.login(input(), CLIENT)).rejects.toThrow('insert failed');
    expect(limiter.reset).toHaveBeenCalledOnce();
    expect(limiter.release).toHaveBeenCalledOnce();
  });

  it('저장된 해시가 손상되면(PasswordHashFormatError) 401로 숨기지 않고 그대로(500), 예약은 실패로 남는다', async () => {
    const { service, hasher, limiter } = setup();
    hasher.verify.mockRejectedValueOnce(new PasswordHashFormatError());
    await expect(service.login(input(), CLIENT)).rejects.toBeInstanceOf(PasswordHashFormatError);
    expect(limiter.reset).not.toHaveBeenCalled();
    expect(limiter.release).not.toHaveBeenCalled();
  });
});
