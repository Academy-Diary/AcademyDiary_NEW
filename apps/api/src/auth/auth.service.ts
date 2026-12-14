/**
 * 로그인(01-auth 3.1)·세션 조회(3.4)·로그아웃(3.5). 처리 순서는 명세 번호 그대로 — 로그인 ①throttler·②검증 파이프는 컨트롤러, ③~⑩은 여기.
 *
 * 실패 카운터(6.2, A3 결정): ③ `acquire`는 **항상 [아이디, IP] 두 키**로 부르고 예약 1회를 남긴다.
 * 실패 경로(없는 아이디·틀린 비밀번호·탈퇴)는 `reset`·`release`를 부르지 않는다 — 예약이 그대로 실패 기록이 된다(A3 R1-3).
 * 비밀번호가 맞고 탈퇴가 아닐 때만 아이디 키 `reset` + IP 키 `release`(이 요청의 예약만)(A3 L1-2).
 * 비밀번호 확인 전에 DB 오류(5xx)가 나면 예약은 실패로 남는다(닫힌 쪽). 확인 뒤 오류(⑦~⑨)는 ⑥에서 이미 되돌렸다.
 *
 * 시각: 초 단위로 자른 `now` 하나를 세션 생성·만료, refresh 만료, access `iat`, 응답에 같이 쓴다(DATETIME은 초 단위).
 * 로그에 아이디·비밀번호·토큰·해시를 넣지 않는다.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type AuthProduct,
  ErrorCode,
  type LoginRequest,
  type LoginResponse,
  RefreshTransport,
  type SessionResponse,
  SessionRevokeReason,
  UserStatus,
} from '@academy/shared';

import { AppException } from '../common/errors/app-exception.js';
import { summarizeErrorForLog } from '../common/logging/sanitize-error.js';
import { AppConfig } from '../config/app-config.js';
import type { Database } from '../db/database.js';
import { InjectDb } from '../db/db.module.js';
import { runInTransaction } from '../db/transaction.js';
import {
  findLoginUser,
  findSessionIdByRefreshTokenHash,
  insertSessionWithToken,
  revokeSession,
  updatePasswordHashIfUnchanged,
} from './auth.repository.js';
import type { AuthContext } from './auth-context.js';
import { readBearerToken } from './guards/auth.guard.js';
import { PasswordHasher } from './password/password-hasher.js';
import { LoginFailureLimiter, loginIdFailureKey, loginIpFailureKey } from './rate-limit/login-failure-limiter.js';
import { findSessionUser } from './session/membership.repository.js';
import { SessionService } from './session/session.service.js';
import { AccessTokenService } from './tokens/access-token.service.js';
import { generateRefreshToken, hashRefreshToken, isRefreshTokenFormat } from './tokens/refresh-token.js';

/** 실패 카운터 차단(3.1-3) — 컨트롤러가 `Retry-After`(초)를 붙여 429로 보낸다 */
export class LoginRateLimitedException extends AppException {
  constructor(readonly retryAfterSeconds: number) {
    super(ErrorCode.RATE_LIMITED);
  }
}

/** 요청에서 컨트롤러가 꺼내 넘기는 값 */
export interface LoginClient {
  /** `req.ip` (trust proxy 반영 — throttler와 같은 값) */
  ip: string | undefined;
  /** 요청의 `ad_rt` 쿠키 (검증 전 값) */
  refreshCookie: string | undefined;
}

export interface LoginOutcome {
  response: LoginResponse;
  /** `COOKIE`면 `Set-Cookie`로 보낼 refresh 원문·수명(초). `BODY`면 null(원문은 응답 본문에) */
  cookie: { token: string; maxAgeSeconds: number } | null;
}

/** 로그아웃 대상 세션을 찾는 값 (3.5-1) — 모두 검증 전 원문. 이 순서대로 처음 찾은 세션 하나를 폐기한다 */
export interface LogoutSources {
  /** ① 본문 `refreshToken`(셸). `''`도 "본문에 있음"이지만 형식이 틀려 못 찾으므로 ②로 넘어간다 */
  bodyRefreshToken: string | undefined;
  /** ② `ad_rt` 쿠키(웹) */
  refreshCookie: string | undefined;
  /** ③ `Authorization` 헤더 — Bearer access의 `sid`(만료 허용) */
  authorization: string | undefined;
}

/** 현재 시각을 초 단위로 자른 값 */
const nowInSeconds = () => new Date(Math.floor(Date.now() / 1000) * 1000);

@Injectable()
export class AuthService {
  readonly #logger = new Logger('AuthService');
  readonly #refreshTtlSeconds: Readonly<Record<AuthProduct, number>>;

  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(LoginFailureLimiter) private readonly limiter: LoginFailureLimiter,
    @Inject(AccessTokenService) private readonly tokens: AccessTokenService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AppConfig) config: AppConfig,
  ) {
    this.#refreshTtlSeconds = config.auth.refreshTokenTtlSeconds;
  }

  async login(input: LoginRequest, client: LoginClient): Promise<LoginOutcome> {
    // ③ 실패 카운터 — 차단이면 사용자 조회·비밀번호 확인 없이 429
    const idKey = loginIdFailureKey(input.loginId);
    const ipKey = loginIpFailureKey(client.ip);
    const check = await this.limiter.acquire([idKey, ipKey]);
    if (check.blocked) throw new LoginRateLimitedException(check.retryAfterSeconds);

    // ④⑤ 없는 아이디도 같은 비용의 해시 검증, 탈퇴도 비밀번호를 확인한 뒤 같은 401 (응답·시간으로 구분되지 않게)
    const user = await findLoginUser(this.db, input.loginId);
    if (user === null) {
      await this.hasher.verifyDummy(input.password);
      throw new AppException(ErrorCode.AUTH_INVALID_CREDENTIALS);
    }
    const passwordMatches = await this.hasher.verify(input.password, user.passwordHash);
    if (!passwordMatches || user.status === UserStatus.WITHDRAWN) {
      throw new AppException(ErrorCode.AUTH_INVALID_CREDENTIALS);
    }

    // ⑥ 성공: 아이디 키 초기화, IP 키는 이 요청의 예약만 되돌림. 약한 해시는 트랜잭션 밖에서 새로 계산
    await this.limiter.reset(idKey);
    await this.limiter.release(ipKey, check.reservation);
    const rehashed = this.hasher.needsRehash(user.passwordHash) ? await this.hasher.hash(input.password) : null;

    const now = nowInSeconds();
    // ⑦ 이 브라우저에 남은 세션 폐기 (실패해도 로그인은 계속)
    await this.#revokeCookieSession(client.refreshCookie, now);

    // ⑧⑨ 세션·refresh 토큰 INSERT + 기본 학원·세션 계산(소속 1회 조회)을 한 트랜잭션에서 — 실패하면 세션이 남지 않는다
    const ttlSeconds = this.#refreshTtlSeconds[input.product];
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const refreshToken = generateRefreshToken();
    const { sessionId, academyId, session } = await runInTransaction(this.db, async (tx) => {
      if (rehashed !== null) await updatePasswordHashIfUnchanged(tx, user.id, user.passwordHash, rehashed);
      const sessionId = await insertSessionWithToken(tx, {
        userId: user.id,
        product: input.product,
        refreshTransport: input.refreshTransport,
        now,
        expiresAt,
        tokenHash: hashRefreshToken(refreshToken),
      });
      return { sessionId, ...(await this.sessions.resolveLoginSession(user, input.product, tx)) };
    });
    const access = await this.tokens.issue({ userId: user.id, sessionId, academyId }, now);

    // ⑩ COOKIE면 본문의 refresh 필드는 null(☑️Q4) + Set-Cookie, BODY면 본문에
    const base = { accessToken: access.token, accessTokenExpiresAt: access.expiresAt.toISOString(), session };
    if (input.refreshTransport === RefreshTransport.COOKIE) {
      return {
        response: { ...base, refreshTransport: RefreshTransport.COOKIE, refreshToken: null, refreshTokenExpiresAt: null },
        cookie: { token: refreshToken, maxAgeSeconds: ttlSeconds },
      };
    }
    return {
      response: { ...base, refreshTransport: RefreshTransport.BODY, refreshToken, refreshTokenExpiresAt: expiresAt.toISOString() },
      cookie: null,
    };
  }

  /**
   * 3.4 세션 조회 — `AuthGuard`가 확인한 세션의 제품과 **토큰의 `aid`**(`last_*` 아님)로 계산한다.
   * 학원 상태로 막지 않는다(학원 가드 없음 — 상태 화면이 이 응답의 `state`로 판정한다, QA A5 S-1).
   */
  async session(auth: AuthContext): Promise<SessionResponse> {
    const user = await findSessionUser(this.db, auth.userId);
    // 가드가 방금 세션과 사용자를 확인했다. 그사이 행이 사라졌거나 탈퇴했으면 가드(4.1-3)와 같게 401
    if (user === null || user.status === UserStatus.WITHDRAWN) throw new AppException(ErrorCode.AUTH_SESSION_REVOKED);
    return this.sessions.buildSession(user, auth.product, auth.tokenAcademyId);
  }

  /**
   * 3.5 로그아웃 — ① 본문 refresh → ② `ad_rt` 쿠키 → ③ Bearer `sid`(만료 허용) 순서로 **처음 찾은** 세션 하나를 `LOGOUT`으로 폐기한다.
   * 형식이 틀린 값은 DB를 조회하지 않고 다음 순서로 넘어간다. 못 찾아도 오류가 아니다(멱등 — 컨트롤러가 204).
   * 사용한 refresh·만료된 세션도 찾는다(3.5-1). 이미 폐기된 세션은 처음 사유·시각을 유지한다(3.5-2, 저장소 조건).
   * DB 오류는 그대로 올린다(5xx) — 폐기하지 못했는데 204로 성공처럼 보이지 않게. 쿠키 삭제는 컨트롤러가 그보다 먼저 한다.
   */
  async logout(sources: LogoutSources): Promise<void> {
    const sessionId =
      (await this.#sessionIdByRefreshToken(sources.bodyRefreshToken)) ??
      (await this.#sessionIdByRefreshToken(sources.refreshCookie)) ??
      (await this.#sessionIdByAccessToken(sources.authorization));
    if (sessionId !== null) await revokeSession(this.db, sessionId, SessionRevokeReason.LOGOUT, nowInSeconds());
  }

  /** refresh 원문 → 세션 id. 형식(43자 base64url)이 틀리면 DB를 조회하지 않고 null (QA A3 W-5) */
  async #sessionIdByRefreshToken(token: string | undefined): Promise<number | null> {
    if (!isRefreshTokenFormat(token)) return null;
    return findSessionIdByRefreshTokenHash(this.db, hashRefreshToken(token));
  }

  /** Bearer access → `sid`. 서명·`alg`·`iss`·`aud`·`typ`·클레임은 확인하고 만료만 허용(3.5-1 ③). 아니면 null */
  async #sessionIdByAccessToken(authorization: string | undefined): Promise<number | null> {
    const token = readBearerToken(authorization);
    if (token === null) return null;
    return (await this.tokens.verifyAllowExpired(token))?.sessionId ?? null;
  }

  /** 3.1-7: 형식이 맞는 `ad_rt`만 DB에서 찾아 `LOGOUT`으로 폐기. 오류는 경고 로그(오류 요약만)만 남기고 넘어간다 */
  async #revokeCookieSession(cookie: string | undefined, now: Date): Promise<void> {
    try {
      const sessionId = await this.#sessionIdByRefreshToken(cookie);
      if (sessionId !== null) await revokeSession(this.db, sessionId, SessionRevokeReason.LOGOUT, now);
    } catch (error) {
      this.#logger.warn('로그인 전 기존 refresh 쿠키 세션을 폐기하지 못함 — 로그인은 계속', { error: summarizeErrorForLog(error) });
    }
  }
}
