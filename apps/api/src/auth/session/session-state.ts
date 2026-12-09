/**
 * 세션 상태 계산 — 순수 함수 (01-auth 2.4·2.5·2.6·3.4). DB·시계·Nest에 의존하지 않는다.
 *
 * - 세션 응답(`SessionService`)과 학원 가드(A5 `AcademyGuard`)가 **같은 함수**(`computeSessionState`)를 쓴다(01-auth 2.4).
 * - 입력 소속 행(`MembershipRecord`)은 `membership.repository.ts`가 소속 + 학원을 한 쿼리로 읽은 값이다.
 * - 제품별 역할: `WEB` = 원장·강사, `MOBILE` = 학부모·학생(shared `WEB_ROLES`·`MOBILE_ROLES`).
 */
import {
  AcademyStatus,
  type ActiveAcademy,
  AuthProduct,
  MemberRole,
  MemberStatus,
  MOBILE_ROLES,
  SessionState,
  type SessionMembership,
  UserStatus,
  WEB_ROLES,
} from '@academy/shared';

/** 소속 한 건 + 그 학원 (조회 결과) */
export interface MembershipRecord {
  memberId: number;
  academyId: number;
  academyName: string;
  academyStatus: AcademyStatus;
  role: MemberRole;
  memberStatus: MemberStatus;
  /** 처음 ACTIVE가 된 시각 (ACTIVE·LEFT면 값 — DB CHECK) */
  joinedAt: Date | null;
  /** 소속 행 생성 시각 (`academy_member.created_at`) */
  createdAt: Date;
  /** 원장의 학원 승인 안내(L-S5d) 확인 시각 */
  academyApprovalAckedAt: Date | null;
  /** `academy.reject_reason` */
  academyRejectReason: string | null;
  /** 학원 신청 시각 (`academy.created_at`) */
  academyCreatedAt: Date;
  /** 학원 재신청 시각 (`academy.reapplied_at`) */
  academyReappliedAt: Date | null;
}

/** 기본 학원 선택에 필요한 사용자 값 */
export interface LastAcademyIds {
  lastWebAcademyId: number | null;
  lastMobileAcademyId: number | null;
}

/** 이 제품에서 쓰는 소속 역할 */
export function rolesForProduct(product: AuthProduct): readonly MemberRole[] {
  return product === AuthProduct.WEB ? WEB_ROLES : MOBILE_ROLES;
}

/** 소속 역할이 이 제품의 역할인지 */
export function isProductRole(role: MemberRole, product: AuthProduct): boolean {
  return rolesForProduct(product).includes(role);
}

/** 학원 id의 소속 행 (역할 무관 — 같은 학원에는 한 사람당 1행, `uq_academy_member_academy_id_user_id`) */
export function findMembership(
  memberships: readonly MembershipRecord[],
  academyId: number | null,
): MembershipRecord | null {
  if (academyId === null) return null;
  return memberships.find((m) => m.academyId === academyId) ?? null;
}

/** 2.6 재발급 때 유지: 이 제품 역할의 소속 행이 있음(상태 무관 — `LEFT`·`REJECTED` 포함) */
export function canKeepOnRefresh(membership: MembershipRecord | null, product: AuthProduct): boolean {
  return membership !== null && isProductRole(membership.role, product);
}

/** 2.6 목록 표시: 이 제품 역할 ∧ 소속 `LEFT`·`REJECTED` 아님 */
export function isListedMembership(membership: MembershipRecord, product: AuthProduct): boolean {
  return (
    isProductRole(membership.role, product) &&
    membership.memberStatus !== MemberStatus.LEFT &&
    membership.memberStatus !== MemberStatus.REJECTED
  );
}

/**
 * 2.6 선택 가능: 목록 표시 ∧ 소속 `ACTIVE` ∧ (학원 `APPROVED` ∨ (원장 ∧ 학원 `PENDING`·`REJECTED`)).
 * 학원 `SUSPENDED`는 원장도 불가, 소속 `PENDING`(강사 승인 대기)도 불가.
 */
export function isSelectableMembership(membership: MembershipRecord, product: AuthProduct): boolean {
  if (!isListedMembership(membership, product) || membership.memberStatus !== MemberStatus.ACTIVE) return false;
  if (membership.academyStatus === AcademyStatus.APPROVED) return true;
  return (
    membership.role === MemberRole.CHIEF &&
    (membership.academyStatus === AcademyStatus.PENDING || membership.academyStatus === AcademyStatus.REJECTED)
  );
}

export interface SessionStateInput {
  product: AuthProduct;
  userStatus: UserStatus;
  /** 토큰의 `aid` */
  academyId: number | null;
  /** `academyId`의 소속 행(역할 무관). 없으면 null */
  membership: MembershipRecord | null;
}

/**
 * 정의되지 않은 학원·소속 상태 값 (ENUM은 끝에 추가만 하므로 값이 늘 수 있다 — QA A4 Y-1).
 * - 컴파일: 인자가 `never`라 새 ENUM 값을 switch에 넣지 않으면 타입 오류 → 2.4 표에 그 값의 자리를 정하게 한다.
 * - 런타임(마이그레이션이 코드보다 먼저 적용된 경우 등): 학원 가드가 열리지 않게 **닫힌 쪽** `MEMBERSHIP_INACTIVE`.
 *   정지·대기처럼 특정 사유를 말하는 state는 사실과 다를 수 있어 쓰지 않는다. L-S6d는 "이 학원을 이용할 수 없어요" +
 *   다른 학원 선택·로그아웃만 제공하므로 모르는 상태에 맞는 가장 좁은 화면이다.
 */
function unknownStatusState(_value: never): SessionState {
  return SessionState.MEMBERSHIP_INACTIVE;
}

/**
 * 2.4 세션 `state` — 위에서부터 처음 맞는 것. `product = WEB`이면 `CONSENT_PENDING`을 건너뛴다.
 * 학원 가드는 `READY`가 아니면 같은 순서의 403 코드를 돌려준다(00-common 5.3).
 * `READY`는 학원 `APPROVED` ∧ 소속 `ACTIVE`일 때만 — 모르는 값은 `unknownStatusState`.
 */
export function computeSessionState(input: SessionStateInput): SessionState {
  const { product, userStatus, academyId, membership } = input;
  if (product === AuthProduct.MOBILE && userStatus === UserStatus.PENDING_CONSENT) return SessionState.CONSENT_PENDING;
  if (academyId === null) return SessionState.NO_ACADEMY;
  if (
    membership === null ||
    membership.academyId !== academyId ||
    membership.memberStatus === MemberStatus.LEFT ||
    !isProductRole(membership.role, product)
  ) {
    return SessionState.MEMBERSHIP_INACTIVE;
  }
  switch (membership.academyStatus) {
    case AcademyStatus.SUSPENDED:
      return SessionState.ACADEMY_SUSPENDED;
    case AcademyStatus.REJECTED:
      return SessionState.ACADEMY_REJECTED;
    case AcademyStatus.PENDING:
      return SessionState.ACADEMY_PENDING;
    case AcademyStatus.APPROVED:
      break;
    default:
      return unknownStatusState(membership.academyStatus);
  }
  switch (membership.memberStatus) {
    case MemberStatus.REJECTED:
      return SessionState.MEMBERSHIP_REJECTED;
    case MemberStatus.PENDING:
      return SessionState.MEMBERSHIP_PENDING;
    case MemberStatus.ACTIVE:
      return SessionState.READY;
    default: // LEFT는 위에서 이미 걸렀다(타입도 좁혀짐)
      return unknownStatusState(membership.memberStatus);
  }
}

/** 오름차순 비교 (시각이 없으면 가장 뒤) */
const timeOf = (date: Date | null) => date?.getTime() ?? Number.POSITIVE_INFINITY;

/**
 * 2.5 기본 활성 학원 — 로그인, 재발급에서 `academyId`가 없거나 유지할 수 없을 때.
 * 1. 제품별 `last_*_academy_id`의 소속이 이 제품 역할이고 `LEFT`·`REJECTED`가 아니면 그 학원
 * 2. 이 제품 역할 ∧ 학원 `APPROVED` ∧ 소속 `ACTIVE` 중 `joined_at`이 가장 이른 것(같으면 소속 id 작은 것)
 * 3. 이 제품 역할 ∧ `LEFT` 아님 중 소속 `created_at`이 가장 늦은 것(같으면 소속 id 큰 것)
 * 4. 없으면 null
 */
export function selectDefaultAcademyId(
  product: AuthProduct,
  last: LastAcademyIds,
  memberships: readonly MembershipRecord[],
): number | null {
  const own = memberships.filter((m) => isProductRole(m.role, product));

  const lastId = product === AuthProduct.WEB ? last.lastWebAcademyId : last.lastMobileAcademyId;
  const lastMembership = findMembership(own, lastId);
  if (lastMembership !== null && isListedMembership(lastMembership, product)) return lastMembership.academyId;

  const ready = own
    .filter((m) => m.academyStatus === AcademyStatus.APPROVED && m.memberStatus === MemberStatus.ACTIVE)
    .sort((a, b) => timeOf(a.joinedAt) - timeOf(b.joinedAt) || a.memberId - b.memberId);
  if (ready[0] !== undefined) return ready[0].academyId;

  const latest = own
    .filter((m) => m.memberStatus !== MemberStatus.LEFT)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.memberId - a.memberId);
  return latest[0]?.academyId ?? null;
}

/**
 * 3.4 `activeAcademy` — `academyId`에 이 제품 역할의 소속 행이 있으면 그 값(`LEFT`·`REJECTED` 포함), 아니면 null.
 * 신청 정보(`rejectReason`·`appliedAt`·`reappliedAt`)는 원장에게만, `rejectReason`은 학원 `REJECTED`일 때만.
 */
export function toActiveAcademy(membership: MembershipRecord | null, product: AuthProduct): ActiveAcademy | null {
  if (membership === null || !isProductRole(membership.role, product)) return null;
  const isChief = membership.role === MemberRole.CHIEF;
  return {
    ...commonFields(membership),
    rejectReason:
      isChief && membership.academyStatus === AcademyStatus.REJECTED ? (membership.academyRejectReason ?? null) : null,
    appliedAt: isChief ? membership.academyCreatedAt.toISOString() : null,
    reappliedAt: isChief ? (membership.academyReappliedAt?.toISOString() ?? null) : null,
    approvalAckRequired:
      isChief && membership.academyStatus === AcademyStatus.APPROVED && membership.academyApprovalAckedAt === null,
  };
}

/** 3.4 `memberships` — 2.6 목록 표시 소속 전체 + `selectable`. 순서는 보장하지 않는다(정렬은 화면) */
export function toSessionMemberships(
  memberships: readonly MembershipRecord[],
  product: AuthProduct,
): SessionMembership[] {
  return memberships
    .filter((m) => isListedMembership(m, product))
    .map((m) => ({ ...commonFields(m), selectable: isSelectableMembership(m, product) }));
}

function commonFields(m: MembershipRecord) {
  return {
    academyId: m.academyId,
    academyName: m.academyName,
    academyStatus: m.academyStatus,
    memberId: m.memberId,
    role: m.role,
    memberStatus: m.memberStatus,
  };
}
