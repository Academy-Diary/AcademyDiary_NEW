/**
 * 세션 응답 조립 (01-auth 3.4) + 기본 활성 학원 선택(2.5).
 *
 * - 소속 + 학원은 한 쿼리(`findMembershipsByUser`)로 읽고, state·활성 학원·목록은 같은 행으로 계산한다 → 서로 어긋나지 않는다.
 * - 판정 규칙은 모두 `session-state.ts`(순수 함수, 학원 가드와 공유)에 있다. 여기서는 조회와 조립만 한다.
 * - `academyId`는 토큰의 `aid`(로그인·전환은 방금 발급한 값). `last_*`가 아니다.
 * - 로그인은 `resolveLoginSession`: 소속을 **한 번** 읽어 기본 학원(2.5)과 그 학원의 세션(3.4)을 같은 행으로 계산한다(QA A4 I-2).
 * - 트랜잭션 안에서 부르려면 `executor`로 tx를 넘긴다(기본은 주입된 `Database`).
 */
import { Injectable } from '@nestjs/common';
import type { AuthProduct, SessionResponse } from '@academy/shared';

import type { Database, DbOrTx } from '../../db/database.js';
import { InjectDb } from '../../db/db.module.js';
import { findMembershipsByUser, type SessionUserRecord } from './membership.repository.js';
import {
  computeSessionState,
  findMembership,
  type MembershipRecord,
  selectDefaultAcademyId,
  toActiveAcademy,
  toSessionMemberships,
} from './session-state.js';

/** 로그인 결과: 새 access의 `aid`와 그 값으로 계산한 세션 응답 */
export interface LoginSession {
  academyId: number | null;
  session: SessionResponse;
}

/** 이미 읽은 소속 행으로 세션 응답을 만든다 (state·활성 학원·목록이 같은 행에서 나온다) */
function assembleSession(
  user: SessionUserRecord,
  product: AuthProduct,
  academyId: number | null,
  memberships: readonly MembershipRecord[],
): SessionResponse {
  const membership = findMembership(memberships, academyId);
  return {
    user: { id: user.id, loginId: user.loginId, name: user.name, status: user.status, systemRole: user.systemRole },
    product,
    state: computeSessionState({ product, userStatus: user.status, academyId, membership }),
    activeAcademy: toActiveAcademy(membership, product),
    memberships: toSessionMemberships(memberships, product),
  };
}

@Injectable()
export class SessionService {
  constructor(@InjectDb() private readonly db: Database) {}

  /** 세션 응답 (`GET /auth/session`, 로그인·전환 응답의 `session`) */
  async buildSession(
    user: SessionUserRecord,
    product: AuthProduct,
    academyId: number | null,
    executor: DbOrTx = this.db,
  ): Promise<SessionResponse> {
    return assembleSession(user, product, academyId, await findMembershipsByUser(executor, user.id));
  }

  /** 로그인 (01-auth 3.1-9): 소속 1회 조회 → 기본 활성 학원(2.5) → 그 학원 기준 세션(3.4) */
  async resolveLoginSession(user: SessionUserRecord, product: AuthProduct, executor: DbOrTx = this.db): Promise<LoginSession> {
    const memberships = await findMembershipsByUser(executor, user.id);
    const academyId = selectDefaultAcademyId(product, user, memberships);
    return { academyId, session: assembleSession(user, product, academyId, memberships) };
  }

  /**
   * 기본 활성 학원 id (2.5 — 로그인, 재발급에서 유지할 수 없을 때). 없으면 null.
   * 소속을 조회한 뒤 순수 함수 `selectDefaultAcademyId`로 고른다(이름을 달리해 둘을 구분 — QA I-6).
   */
  async resolveDefaultAcademyId(
    user: SessionUserRecord,
    product: AuthProduct,
    executor: DbOrTx = this.db,
  ): Promise<number | null> {
    return selectDefaultAcademyId(product, user, await findMembershipsByUser(executor, user.id));
  }
}
