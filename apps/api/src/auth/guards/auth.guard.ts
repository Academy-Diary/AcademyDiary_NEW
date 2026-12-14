/**
 * `AuthGuard` — 전역(`APP_GUARD`), `@Public()`이면 건너뜀 (01-auth 4.1, 00-common 8장).
 *
 * 1. `Authorization: Bearer <토큰>`이 아니면 401 `AUTH_REQUIRED`
 * 2. access 검증(`AccessTokenService.verify`): 만료 `AUTH_TOKEN_EXPIRED`, 그 밖 `AUTH_TOKEN_INVALID` — 이때는 DB를 읽지 않는다
 * 3. `sid` 세션 + 사용자 한 쿼리: 없음 · `user_id ≠ sub` · 폐기 · 만료 · 탈퇴(`WITHDRAWN`) → 401 `AUTH_SESSION_REVOKED`
 *    (탈퇴 사용자는 여기서 끝나 학원 가드까지 가지 않는다 — `computeSessionState`는 `WITHDRAWN`을 보지 않으므로, QA A4 I-3)
 * 4. 통과: 인증 컨텍스트 + 접근 로그용 요청 컨텍스트 `userId`
 */
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, UserStatus } from '@academy/shared';
import type { Request } from 'express';

import { AppException } from '../../common/errors/app-exception.js';
import { getRequestContextOf } from '../../common/request-context/request-context.js';
import type { Database } from '../../db/database.js';
import { InjectDb } from '../../db/db.module.js';
import { setAuthContext } from '../auth-context.js';
import { IS_PUBLIC_KEY } from '../decorators/public.js';
import { type AuthSessionRecord, findAuthSession } from '../session/auth-session.repository.js';
import { AccessTokenService } from '../tokens/access-token.service.js';

/** 인증 방식 이름은 대소문자를 구분하지 않는다(RFC 9110 11.1). 토큰은 공백 없는 한 덩어리 */
const BEARER = /^Bearer +(\S+) *$/i;

export function readBearerToken(header: string | undefined): string | null {
  return BEARER.exec(header ?? '')?.[1] ?? null;
}

/** 이 세션으로 요청을 받아도 되는지 — 세션 만료는 `expires_at <= now` */
export function isUsableSession(session: AuthSessionRecord | null, userId: number, now: Date): session is AuthSessionRecord {
  return (
    session !== null &&
    session.userId === userId &&
    session.revokedAt === null &&
    session.expiresAt.getTime() > now.getTime() &&
    session.userStatus !== UserStatus.WITHDRAWN
  );
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AccessTokenService) private readonly tokens: AccessTokenService,
    @InjectDb() private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const token = readBearerToken(request.headers.authorization);
    if (token === null) throw new AppException(ErrorCode.AUTH_REQUIRED);

    const now = new Date();
    const claims = await this.tokens.verify(token, now);
    const session = await findAuthSession(this.db, claims.sessionId);
    if (!isUsableSession(session, claims.userId, now)) throw new AppException(ErrorCode.AUTH_SESSION_REVOKED);

    setAuthContext(request, {
      userId: claims.userId,
      sessionId: claims.sessionId,
      tokenAcademyId: claims.academyId,
      product: session.product,
      userStatus: session.userStatus,
      systemRole: session.systemRole,
    });
    const requestContext = getRequestContextOf(request);
    if (requestContext) requestContext.userId = claims.userId;
    return true;
  }
}
