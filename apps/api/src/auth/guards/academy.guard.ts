/**
 * `AcademyGuard` — 전역 등록, `@AcademyRoles(...)`가 있는 경로에서만 동작 (01-auth 4.2, 00-common 8장).
 *
 * 1. 토큰 `aid`로 소속 + 학원 한 쿼리(`findMembershipByAcademy`, 사용자 id도 조건 — 다른 사람·다른 학원의 소속은 읽지 않는다)
 * 2. 세션 응답과 **같은 함수**(`computeSessionState`)로 state → `READY`가 아니면 같은 순서의 403 코드(00-common 5.3)
 *    다른 학원의 aid(소속 없음)·다른 제품 역할·`LEFT` → 403 `MEMBERSHIP_INACTIVE`
 * 3. 역할: `ROLE_INCLUDES`(원장 ⊃ 강사)로 `@AcademyRoles` 중 하나를 가졌는지 → 아니면 403 `FORBIDDEN`
 * 4. 통과: 컨텍스트에 `memberId`·`role`, 접근 로그용 요청 컨텍스트 `academyId`
 * 매 요청 DB로 다시 확인하므로 토큰 발급 뒤의 퇴원·정지·역할 변경이 다음 요청부터 반영된다(00-common 2.4).
 */
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AcademyStatus,
  type AcademyStateErrorCode,
  ErrorCode,
  MemberRole,
  MemberStatus,
  SessionState,
  UserStatus,
} from '@academy/shared';

import { AppException } from '../../common/errors/app-exception.js';
import { getRequestContextOf } from '../../common/request-context/request-context.js';
import type { Database } from '../../db/database.js';
import { InjectDb } from '../../db/db.module.js';
import { getAuthContext, setAuthContext } from '../auth-context.js';
import { ACADEMY_ROLES_KEY } from '../decorators/academy-roles.js';
import {
  ALLOW_ACADEMY_STATES_KEY,
  type AllowableAcademyState,
  isAllowableAcademyState,
} from '../decorators/allow-academy-states.js';
import { findMembershipByAcademy } from '../session/membership.repository.js';
import { computeSessionState, type SessionStateInput } from '../session/session-state.js';

/** 역할 포함 관계 — 이 표 한 곳에만 둔다(00-common 8장). 키 역할의 소속은 값의 역할 경로에 들어갈 수 있다 */
export const ROLE_INCLUDES: Readonly<Record<MemberRole, readonly MemberRole[]>> = {
  [MemberRole.CHIEF]: [MemberRole.CHIEF, MemberRole.TEACHER],
  [MemberRole.TEACHER]: [MemberRole.TEACHER],
  [MemberRole.PARENT]: [MemberRole.PARENT],
  [MemberRole.STUDENT]: [MemberRole.STUDENT],
};

/** state → 학원 가드 403 코드 (01-auth 2.4 표의 마지막 열) */
export const STATE_ERROR_CODES: Readonly<Record<Exclude<SessionState, 'READY'>, AcademyStateErrorCode>> = {
  [SessionState.CONSENT_PENDING]: ErrorCode.CONSENT_PENDING,
  [SessionState.NO_ACADEMY]: ErrorCode.ACADEMY_NOT_SELECTED,
  [SessionState.MEMBERSHIP_INACTIVE]: ErrorCode.MEMBERSHIP_INACTIVE,
  [SessionState.ACADEMY_SUSPENDED]: ErrorCode.ACADEMY_SUSPENDED,
  [SessionState.ACADEMY_REJECTED]: ErrorCode.ACADEMY_REJECTED,
  [SessionState.ACADEMY_PENDING]: ErrorCode.ACADEMY_PENDING,
  [SessionState.MEMBERSHIP_REJECTED]: ErrorCode.MEMBERSHIP_REJECTED,
  [SessionState.MEMBERSHIP_PENDING]: ErrorCode.MEMBERSHIP_PENDING,
};

/**
 * 면제할 조건이 없는 state. 컴파일: 허용 목록에 새 state를 넣고 `waive`에 빠뜨리면 인자가 `never`가 아니어서 타입 오류.
 * 런타임: 입력을 바꾸지 않는다 → 같은 state가 되풀이되어 `resolveGuardState`의 상한에서 닫힌 쪽으로 끝난다(QA A5 R1-1).
 */
function cannotWaive(_state: never, input: SessionStateInput): SessionStateInput {
  return input;
}

/** 허용한 state의 조건만 없는 것으로 바꾼 입력 (허용 state는 소속 행이 있어야 생기는 것만 — `AllowableAcademyState`) */
function waive(input: SessionStateInput, state: AllowableAcademyState): SessionStateInput {
  const { membership } = input;
  switch (state) {
    case SessionState.CONSENT_PENDING:
      return { ...input, userStatus: UserStatus.ACTIVE };
    case SessionState.ACADEMY_SUSPENDED:
    case SessionState.ACADEMY_REJECTED:
    case SessionState.ACADEMY_PENDING:
      return membership === null ? input : { ...input, membership: { ...membership, academyStatus: AcademyStatus.APPROVED } };
    case SessionState.MEMBERSHIP_REJECTED:
    case SessionState.MEMBERSHIP_PENDING:
      return membership === null ? input : { ...input, membership: { ...membership, memberStatus: MemberStatus.ACTIVE } };
    default:
      return cannotWaive(state, input);
  }
}

/** 면제할 수 있는 조건의 수 — 사용자(보호자 동의 대기)·학원 상태·소속 상태. 면제할 때마다 하나가 사라지므로 이보다 많이 돌 수 없다 */
const MAX_WAIVES = 3;

/**
 * 학원 가드의 state. `@AllowAcademyStates`로 허용한 state는 그 조건만 면제하고 다시 계산한다 —
 * 허용한 state가 그보다 뒤 순서의 막힘(예: 학원 `PENDING` 뒤의 소속 `PENDING`)을 가리지 않게.
 * 끝나는 것을 두 겹으로 보장한다(QA A5 Y-1·R1-1):
 * - 허용 가능한 state만 면제한다 — 타입을 우회해 들어온 `READY`·`NO_ACADEMY`·`MEMBERSHIP_INACTIVE`는 면제하지 않는다.
 * - 허용 목록과 무관한 고정 상한(`MAX_WAIVES`): 목록·판정 함수·`waive`를 잘못 고쳐 같은 state가 되풀이돼도
 *   상한을 넘으면 닫힌 쪽 `MEMBERSHIP_INACTIVE`로 끝낸다(동기 반복이라 끝나지 않으면 서버 전체가 멈춘다).
 */
export function resolveGuardState(input: SessionStateInput, allowed: readonly AllowableAcademyState[]): SessionState {
  let state = computeSessionState(input);
  for (let waived = 0; isAllowableAcademyState(state) && allowed.includes(state); waived++) {
    if (waived === MAX_WAIVES) return SessionState.MEMBERSHIP_INACTIVE;
    input = waive(input, state);
    state = computeSessionState(input);
  }
  return state;
}

@Injectable()
export class AcademyGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @InjectDb() private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<MemberRole[] | undefined>(ACADEMY_ROLES_KEY, targets);
    const allowed = this.reflector.getAllAndOverride<AllowableAcademyState[] | undefined>(ALLOW_ACADEMY_STATES_KEY, targets);
    if (roles === undefined) {
      // 허용 state만 있으면 학원 확인 없이 열린다(fail-open) → 경로 설정 오류 500 (QA A5 Y-2)
      if (allowed !== undefined) throw new Error('AcademyGuard: @AllowAcademyStates는 @AcademyRoles와 함께 써야 합니다');
      return true;
    }
    const request = context.switchToHttp().getRequest<object>();
    const auth = getAuthContext(request);
    // AuthGuard 뒤에 등록돼 있으므로 없으면 경로 설정 오류(@Public + @AcademyRoles) → 500
    if (auth === undefined) throw new Error('AcademyGuard: 인증 컨텍스트가 없습니다 (@Public 경로에 @AcademyRoles를 붙일 수 없음)');

    const { userId, tokenAcademyId, product, userStatus } = auth;
    const membership = tokenAcademyId === null ? null : await findMembershipByAcademy(this.db, userId, tokenAcademyId);
    const state = resolveGuardState({ product, userStatus, academyId: tokenAcademyId, membership }, allowed ?? []);
    if (state !== SessionState.READY) throw new AppException(STATE_ERROR_CODES[state]);
    // READY면 aid의 이 제품 역할 소속이 있다(computeSessionState) — 타입을 좁히기 위한 확인
    if (membership === null) throw new AppException(ErrorCode.MEMBERSHIP_INACTIVE);
    if (!roles.some((role) => ROLE_INCLUDES[membership.role].includes(role))) throw new AppException(ErrorCode.FORBIDDEN);

    setAuthContext(request, { ...auth, academyId: membership.academyId, memberId: membership.memberId, role: membership.role });
    const requestContext = getRequestContextOf(request);
    if (requestContext) requestContext.academyId = membership.academyId;
    return true;
  }
}
