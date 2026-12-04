/**
 * access 토큰 발급·검증 — `jose` 6.2.19, JWT HS256 (01-auth 2.2, 00-common 7.1, decisions/auth.md 3.2).
 *
 * - payload: `sub`(user.id 문자열) · `sid`(auth_session.id 문자열) · `aid`(활성 학원 id 또는 null) · `typ: "access"` · `iss` · `aud` · `iat` · `exp`.
 * - 검증: 알고리즘 `HS256`만, 서명 → `iss`·`aud`(jose) → `exp`(jose, 시계 허용 오차 0초) → 클레임 형식(여기서).
 *   만료 `ERR_JWT_EXPIRED` → `AUTH_TOKEN_EXPIRED`, 그 밖의 모든 실패 → `AUTH_TOKEN_INVALID`(오류 코드로 구분, 메시지 비교 안 함).
 * - 로그아웃(01-auth 3.5-1 ③)은 `verifyAllowExpired()`: 서명·`iss`·`aud`·`typ`·클레임은 그대로 보고 만료만 허용한다.
 * - 비밀키(QA A2 I-3): 생성자에서 키 바이트만 꺼내 비공개 필드(`#key`)에 두고 `AppConfig` 객체는 보관하지 않는다.
 *   이 서비스는 로그를 남기지 않는다 — 설정 객체·토큰·클레임을 로그에 넣지 않는다.
 * - 현재 시각은 인자(`now`)로 받는다: 로그인·재발급이 세션 만료 계산과 같은 시각을 쓰고, 테스트는 가짜 시계 없이 시각을 넣는다.
 */
import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '@academy/shared';
import { errors, jwtVerify, type JWTPayload, SignJWT } from 'jose';

import { AppException } from '../../common/errors/app-exception.js';
import { AppConfig } from '../../config/app-config.js';

export const ACCESS_TOKEN_ALGORITHM = 'HS256';
export const ACCESS_TOKEN_ISSUER = 'academy-diary';
export const ACCESS_TOKEN_AUDIENCE = 'academy-diary-api';
export const ACCESS_TOKEN_TYPE = 'access';

/** access 토큰이 담는 값 (01-auth 2.2). id는 모두 양의 안전 정수 */
export interface AccessTokenClaims {
  userId: number;
  sessionId: number;
  /** 활성 학원. 없으면 null (`state = NO_ACADEMY`) */
  academyId: number | null;
}

export interface IssuedAccessToken {
  token: string;
  /** 응답 `accessTokenExpiresAt` (= `exp`, 초 단위) */
  expiresAt: Date;
}

/** 양의 정수 십진 문자열(앞자리 0 없음) + 안전 정수 범위 — `sub`·`sid` */
const POSITIVE_INT_STRING = /^[1-9][0-9]{0,15}$/;

function parseIdString(value: unknown): number | null {
  if (typeof value !== 'string' || !POSITIVE_INT_STRING.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

/**
 * jose가 서명·`iss`·`aud`·`exp`를 확인한 뒤의 payload에서 우리 클레임 형식을 확인한다(01-auth 2.2 "access 검증").
 * `iat`·`exp`는 필수(jose `requiredClaims`가 존재를, 여기서 정수·`iat < exp`를), `aid`는 키가 반드시 있어야 한다(null 허용).
 * `aud`는 배열이 아니라 우리 값 문자열 하나만 받는다(우리가 발급하는 모양 그대로).
 */
function readClaims(payload: JWTPayload): AccessTokenClaims | null {
  if (payload.typ !== ACCESS_TOKEN_TYPE || payload.aud !== ACCESS_TOKEN_AUDIENCE) return null;
  // 우리가 발급하는 모양: 정수 초, iat < exp (QA A3 W-2)
  const { iat, exp } = payload;
  if (typeof iat !== 'number' || typeof exp !== 'number' || !Number.isSafeInteger(iat) || !Number.isSafeInteger(exp) || iat >= exp) return null;
  const userId = parseIdString(payload.sub);
  const sessionId = parseIdString(payload.sid);
  if (userId === null || sessionId === null || !Object.hasOwn(payload, 'aid')) return null;
  const { aid } = payload;
  if (aid !== null && !(typeof aid === 'number' && Number.isSafeInteger(aid) && aid > 0)) return null;
  return { userId, sessionId, academyId: aid };
}

function assertClaims(claims: AccessTokenClaims): void {
  const isId = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
  if (!isId(claims.userId) || !isId(claims.sessionId) || !(claims.academyId === null || isId(claims.academyId))) {
    throw new RangeError('access 토큰 클레임이 올바르지 않습니다 (id는 양의 안전 정수, 학원은 null 가능)');
  }
}

const toEpochSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

@Injectable()
export class AccessTokenService {
  /** HS256 키 (`JWT_ACCESS_SECRET`의 UTF-8 바이트). 비공개 필드라 `util.inspect`·JSON 직렬화에 나오지 않는다 */
  readonly #key: Uint8Array;
  readonly #ttlSeconds: number;

  constructor(@Inject(AppConfig) config: AppConfig) {
    this.#key = new TextEncoder().encode(config.auth.jwtAccessSecret);
    this.#ttlSeconds = config.auth.accessTokenTtlSeconds;
  }

  /** 새 access 토큰. `iat` = now(초 내림), `exp` = iat + `ACCESS_TOKEN_TTL_SECONDS` */
  async issue(claims: AccessTokenClaims, now: Date = new Date()): Promise<IssuedAccessToken> {
    assertClaims(claims);
    const issuedAt = toEpochSeconds(now);
    const expiresAt = issuedAt + this.#ttlSeconds;
    const token = await new SignJWT({ sid: String(claims.sessionId), aid: claims.academyId, typ: ACCESS_TOKEN_TYPE })
      .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM })
      .setSubject(String(claims.userId))
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(this.#key);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  /**
   * `AuthGuard`용 검증 (01-auth 4.1). 만료 → 401 `AUTH_TOKEN_EXPIRED`, 서명·형식·`alg`·`iss`·`aud`·`typ`·클레임 오류 → 401 `AUTH_TOKEN_INVALID`.
   * 만료됐더라도 클레임 형식이 틀리면 `AUTH_TOKEN_INVALID`(형식이 맞는 우리 토큰만 "만료"로 본다).
   * 세션 폐기·사용자 상태는 여기서 보지 않는다(가드가 DB로 — A5).
   */
  async verify(token: string, now: Date = new Date()): Promise<AccessTokenClaims> {
    const result = await this.#verify(token, now);
    if (result.claims === null) throw new AppException(ErrorCode.AUTH_TOKEN_INVALID);
    if (result.expired) throw new AppException(ErrorCode.AUTH_TOKEN_EXPIRED);
    return result.claims;
  }

  /**
   * 로그아웃용 (01-auth 3.5-1 ③): 서명·`alg`·`iss`·`aud`·`typ`·클레임은 확인하고 **만료만 허용**한다. 실패하면 null(로그아웃은 오류를 내지 않는다).
   */
  async verifyAllowExpired(token: string, now: Date = new Date()): Promise<AccessTokenClaims | null> {
    return (await this.#verify(token, now)).claims;
  }

  async #verify(token: string, now: Date): Promise<{ claims: AccessTokenClaims | null; expired: boolean }> {
    if (typeof token !== 'string' || token === '') return { claims: null, expired: false };
    try {
      const { payload } = await jwtVerify(token, this.#key, {
        algorithms: [ACCESS_TOKEN_ALGORITHM],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        requiredClaims: ['sub', 'iat', 'exp'],
        clockTolerance: 0,
        currentDate: now,
      });
      return { claims: readClaims(payload), expired: false };
    } catch (error) {
      // jose는 서명 → iss·aud → exp 순서로 확인한다(6.2.19 lib/jwt_claims_set.js). JWTExpired면 그 앞 단계는 모두 통과한 payload다
      if (error instanceof errors.JWTExpired && error.claim === 'exp') {
        return { claims: readClaims(error.payload), expired: true };
      }
      return { claims: null, expired: false };
    }
  }
}
