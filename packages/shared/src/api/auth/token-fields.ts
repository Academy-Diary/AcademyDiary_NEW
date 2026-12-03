/**
 * 로그인·재발급·전환 응답이 함께 쓰는 토큰 필드 (00-common 7.3, 01-auth 3.1·3.2).
 * 패키지 진입점에서 내보내지 않는 내부 모듈이다.
 *
 * refresh 필드는 `refreshTransport` 판별 유니온으로 정의한다(☑️Q4).
 * - `COOKIE`: `refreshToken`·`refreshTokenExpiresAt`은 반드시 `null` → 서버가 실수로 토큰을 넣으면 직렬화 단계에서 실패(500)해 본문에 실리지 않는다
 * - `BODY`: 둘 다 값(셸이 `secureStore`에 저장)
 */
import { z } from 'zod';

import { RefreshTransport } from '../../domain/account.js';
import { IsoDateTimeResponse } from '../common/datetime.js';

export const accessTokenFields = {
  /** Bearer 헤더에 실을 JWT. 클라이언트는 해석하지 않는다(00-common 7.1) */
  accessToken: z.string().min(1),
  accessTokenExpiresAt: IsoDateTimeResponse,
};

export const cookieRefreshFields = {
  refreshTransport: z.literal(RefreshTransport.COOKIE),
  refreshToken: z.null(),
  refreshTokenExpiresAt: z.null(),
};

export const bodyRefreshFields = {
  refreshTransport: z.literal(RefreshTransport.BODY),
  refreshToken: z.string().min(1),
  refreshTokenExpiresAt: IsoDateTimeResponse,
};
