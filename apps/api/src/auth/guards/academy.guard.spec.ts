import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ACADEMY_STATE_ERROR_CODES,
  AcademyStatus,
  AuthProduct,
  ErrorCode,
  MemberRole,
  MemberStatus,
  SessionState,
  SystemRole,
  UserStatus,
} from '@academy/shared';

import { AppException } from '../../common/errors/app-exception.js';
import { attachRequestContext, createRequestContext, getRequestContextOf } from '../../common/request-context/request-context.js';
import type { Database } from '../../db/database.js';
import { type AuthContext, getAuthContext, setAuthContext } from '../auth-context.js';
import { AcademyRoles } from '../decorators/academy-roles.js';
import { AllowAcademyStates } from '../decorators/allow-academy-states.js';
import { findMembershipByAcademy } from '../session/membership.repository.js';
import { computeSessionState, type MembershipRecord } from '../session/session-state.js';
import { AcademyGuard, resolveGuardState, STATE_ERROR_CODES } from './academy.guard.js';

vi.mock('../session/membership.repository.js', () => ({ findMembershipByAcademy: vi.fn() }));
// 판정 함수는 실제 구현 그대로 감싼다 — 상한 테스트만 되풀이되는 state를 흉내 낸다
vi.mock('../session/session-state.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../session/session-state.js')>();
  return { ...actual, computeSessionState: vi.fn(actual.computeSessionState) };
});
const compute = vi.mocked(computeSessionState);
const lookup = vi.mocked(findMembershipByAcademy);
const guard = new AcademyGuard(new Reflector(), {} as Database);

class Routes {
  @AcademyRoles(MemberRole.TEACHER)
  teacher() {}
  @AcademyRoles(MemberRole.CHIEF)
  chief() {}
  @AcademyRoles(MemberRole.PARENT, MemberRole.STUDENT)
  family() {}
  @AcademyRoles(MemberRole.CHIEF)
  @AllowAcademyStates(SessionState.ACADEMY_PENDING)
  chiefPending() {}
  @AllowAcademyStates(SessionState.ACADEMY_PENDING)
  allowOnly() {}
  none() {}
}
/** 클래스 단위 (QA A5 Y-3): 메서드에 없으면 클래스 값, 메서드에 있으면 메서드 값(`getAllAndOverride`) */
@AcademyRoles(MemberRole.CHIEF)
class ChiefClass {
  inherit() {}
  @AcademyRoles(MemberRole.TEACHER)
  teacher() {}
}
@AllowAcademyStates(SessionState.ACADEMY_PENDING)
class PendingClass {
  @AcademyRoles(MemberRole.CHIEF)
  chief() {}
}
type RouteClass = new () => object;

const AUTH: AuthContext = { userId: 12, sessionId: 34, tokenAcademyId: 5, product: AuthProduct.WEB, userStatus: UserStatus.ACTIVE, systemRole: SystemRole.USER };

const DAY = new Date('2026-11-01T00:00:00Z');
const member = (o: Partial<MembershipRecord> = {}): MembershipRecord => ({
  memberId: 2001, academyId: 5, academyName: '다온수학학원', role: MemberRole.TEACHER,
  academyStatus: AcademyStatus.APPROVED, memberStatus: MemberStatus.ACTIVE, joinedAt: DAY, createdAt: DAY,
  academyApprovalAckedAt: null, academyRejectReason: null, academyCreatedAt: DAY, academyReappliedAt: null,
  ...o,
});

function run(route: string, auth: AuthContext | undefined, found: MembershipRecord | null = member(), cls: RouteClass = Routes) {
  lookup.mockResolvedValue(found);
  const request = {};
  attachRequestContext(request, createRequestContext());
  if (auth) setAuthContext(request, auth);
  const context = {
    getHandler: () => (cls.prototype as Record<string, unknown>)[route],
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { request, result: guard.canActivate(context) };
}

async function codeOf(route: string, auth: AuthContext, found?: MembershipRecord | null, cls?: RouteClass): Promise<string> {
  const error = await run(route, auth, found, cls).result.then(() => null, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(AppException);
  return (error as AppException).code;
}

describe('AcademyGuard', () => {
  beforeEach(() => lookup.mockReset());

  it('state → 403 코드 표: READY 외 8개, 00-common 5.3 우선순위와 같은 순서', () => {
    expect(Object.keys(STATE_ERROR_CODES)).toEqual(Object.values(SessionState).filter((s) => s !== SessionState.READY));
    expect(Object.values(STATE_ERROR_CODES)).toEqual([...ACADEMY_STATE_ERROR_CODES]);
  });

  it('@AcademyRoles가 없으면 조회 없이 통과, 있는데 인증 컨텍스트가 없으면(@Public + @AcademyRoles) 설정 오류', async () => {
    await expect(run('none', undefined).result).resolves.toBe(true);
    expect(lookup).not.toHaveBeenCalled();
    await expect(run('teacher', undefined).result).rejects.toThrow(/@Public/);
  });

  it('@AllowAcademyStates만 있고 @AcademyRoles가 없으면 조회 없이 설정 오류 — 학원 확인 없이 열리지 않게 (QA Y-2)', async () => {
    await expect(run('allowOnly', AUTH).result).rejects.toThrow(/@AcademyRoles와 함께/);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('클래스 단위 @AcademyRoles·@AllowAcademyStates도 적용, 메서드 값이 클래스 값을 덮는다 (QA Y-3)', async () => {
    expect(await codeOf('inherit', AUTH, member(), ChiefClass)).toBe(ErrorCode.FORBIDDEN); // 클래스 CHIEF ← 강사 소속
    await expect(run('teacher', AUTH, member(), ChiefClass).result).resolves.toBe(true); // 메서드 TEACHER가 덮음
    const pendingChief = member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING });
    await expect(run('chief', AUTH, pendingChief, PendingClass).result).resolves.toBe(true); // 클래스 허용 + 메서드 역할
  });

  it('aid 없음 → 조회 없이 ACADEMY_NOT_SELECTED, MOBILE 동의 대기는 CONSENT_PENDING이 먼저 (WEB 건너뜀은 e2e)', async () => {
    expect(await codeOf('teacher', { ...AUTH, tokenAcademyId: null })).toBe(ErrorCode.ACADEMY_NOT_SELECTED);
    const consent = { ...AUTH, tokenAcademyId: null, product: AuthProduct.MOBILE, userStatus: UserStatus.PENDING_CONSENT };
    expect(await codeOf('family', consent)).toBe(ErrorCode.CONSENT_PENDING);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('학원 경계: 컨텍스트의 사용자·aid로만 조회, 소속 없는 학원·다른 제품 역할 → MEMBERSHIP_INACTIVE', async () => {
    expect(await codeOf('teacher', AUTH, null)).toBe(ErrorCode.MEMBERSHIP_INACTIVE);
    expect(lookup).toHaveBeenCalledWith(expect.anything(), 12, 5);
    expect(await codeOf('family', AUTH, member({ role: MemberRole.PARENT }))).toBe(ErrorCode.MEMBERSHIP_INACTIVE);
  });

  it('역할: 원장 ⊃ 강사, 강사 → 원장 경로·학부모 → 강사 경로 FORBIDDEN (상태 9종·겹침은 e2e)', async () => {
    await expect(run('teacher', AUTH, member({ role: MemberRole.CHIEF })).result).resolves.toBe(true);
    expect(await codeOf('chief', AUTH, member())).toBe(ErrorCode.FORBIDDEN);
    const mobile = { ...AUTH, product: AuthProduct.MOBILE };
    await expect(run('family', mobile, member({ role: MemberRole.STUDENT })).result).resolves.toBe(true);
    expect(await codeOf('teacher', mobile, member({ role: MemberRole.PARENT }))).toBe(ErrorCode.FORBIDDEN);
  });

  it('통과: 컨텍스트에 토큰 값(tokenAcademyId)은 그대로 + DB로 확인한 학원 id·소속 id·역할, 접근 로그 academyId', async () => {
    const { request, result } = run('teacher', AUTH, member({ role: MemberRole.CHIEF }));
    await result;
    expect(getAuthContext(request)).toEqual({ ...AUTH, tokenAcademyId: 5, academyId: 5, memberId: 2001, role: MemberRole.CHIEF });
    expect(getRequestContextOf(request)?.academyId).toBe(5);
  });

  it('@AllowAcademyStates: 허용 state는 통과, 역할 확인은 그대로', async () => {
    await expect(run('chiefPending', AUTH, member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING })).result).resolves.toBe(true);
    expect(await codeOf('chiefPending', AUTH, member({ academyStatus: AcademyStatus.PENDING }))).toBe(ErrorCode.FORBIDDEN);
    expect(await codeOf('chief', AUTH, member({ role: MemberRole.CHIEF, academyStatus: AcademyStatus.PENDING }))).toBe(
      ErrorCode.ACADEMY_PENDING,
    );
  });

  it('resolveGuardState: 타입을 우회한 READY·NO_ACADEMY·MEMBERSHIP_INACTIVE는 면제하지 않고 끝난다 (QA Y-1·R1-1)', () => {
    // 방어를 잘못 고쳐도 고정 상한에서 MEMBERSHIP_INACTIVE로 끝나므로 아래 기대값과 달라져 멈추지 않고 실패한다
    const bypass = [SessionState.READY, SessionState.NO_ACADEMY, SessionState.MEMBERSHIP_INACTIVE] as never[];
    const base = { product: AuthProduct.WEB, userStatus: UserStatus.ACTIVE };
    expect(resolveGuardState({ ...base, academyId: null, membership: null }, bypass)).toBe(SessionState.NO_ACADEMY);
    expect(resolveGuardState({ ...base, academyId: 5, membership: null }, bypass)).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(resolveGuardState({ ...base, academyId: 5, membership: member() }, bypass)).toBe(SessionState.READY);
  });

  it('resolveGuardState: 허용 state의 조건만 면제 — 뒤 순서의 막힘은 그대로', () => {
    const input = (o: Partial<MembershipRecord>, userStatus: UserStatus = UserStatus.ACTIVE) => ({
      product: AuthProduct.MOBILE,
      userStatus,
      academyId: 5,
      membership: member({ role: MemberRole.STUDENT, ...o }),
    });
    const pendingBoth = input({ academyStatus: AcademyStatus.PENDING, memberStatus: MemberStatus.PENDING });
    expect(resolveGuardState(pendingBoth, [SessionState.ACADEMY_PENDING])).toBe(SessionState.MEMBERSHIP_PENDING);
    expect(resolveGuardState(pendingBoth, [SessionState.ACADEMY_PENDING, SessionState.MEMBERSHIP_PENDING])).toBe(SessionState.READY);
    const consentSuspended = input({ academyStatus: AcademyStatus.SUSPENDED }, UserStatus.PENDING_CONSENT);
    expect(resolveGuardState(consentSuspended, [SessionState.CONSENT_PENDING])).toBe(SessionState.ACADEMY_SUSPENDED);
    expect(resolveGuardState(input({ memberStatus: MemberStatus.LEFT }), [SessionState.MEMBERSHIP_PENDING])).toBe(
      SessionState.MEMBERSHIP_INACTIVE,
    );
    // 동의 대기 + 소속 없음: 면제해도 소속 확인은 그대로
    expect(resolveGuardState({ ...input({}, UserStatus.PENDING_CONSENT), membership: null }, [SessionState.CONSENT_PENDING])).toBe(
      SessionState.MEMBERSHIP_INACTIVE,
    );
  });

  it('resolveGuardState: 면제해도 같은 state가 되풀이되면 고정 상한(3번)에서 MEMBERSHIP_INACTIVE로 끝난다 (QA R1-1)', () => {
    // waive가 듣지 않는 경우(목록·면제 함수를 잘못 고친 경우)를 흉내. 상한이 없어도 멈추지 않게 20번째부터 READY
    let calls = 0;
    compute.mockClear().mockImplementation(() => (++calls > 20 ? SessionState.READY : SessionState.ACADEMY_PENDING));
    const input = { product: AuthProduct.WEB, userStatus: UserStatus.ACTIVE, academyId: 5, membership: member() };
    try {
      expect(resolveGuardState(input, [SessionState.ACADEMY_PENDING])).toBe(SessionState.MEMBERSHIP_INACTIVE);
      expect(compute).toHaveBeenCalledTimes(4); // 처음 1번 + 면제 3번
    } finally {
      compute.mockReset(); // 실제 구현으로 되돌림
    }
    expect(resolveGuardState(input, [])).toBe(SessionState.READY); // 되돌린 뒤에는 실제 판정
  });
});
