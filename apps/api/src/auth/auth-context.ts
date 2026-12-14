/**
 * 가드가 만든 인증 컨텍스트 (01-auth 4.1·4.2, 00-common 8장). 서비스는 **이 값만** 쓰고 요청 본문·쿼리의 academyId·memberId를 믿지 않는다.
 * 요청 객체에 Symbol 키로 붙인다(문자열 키와 충돌하지 않게). 핸들러는 `@CurrentAuth()`로 받는다.
 */
import type { AuthProduct, MemberRole, SystemRole, UserStatus } from '@academy/shared';

/** `AuthGuard` 통과 — 사용자·세션 상태는 이번 요청에서 DB로 확인한 값 */
export interface AuthContext {
  userId: number;
  sessionId: number;
  /**
   * 토큰의 `aid`. **소속 확인 전 값** — 학원 범위 데이터에는 쓰지 않는다(`AcademyGuard`를 지난 `AcademyAuthContext.academyId`만).
   * 이름을 확인된 값(`academyId`)과 달리 둬서, `@AcademyRoles` 없는 핸들러가 학원 범위 쿼리에 실수로 넣을 수 없게 한다(QA A5 Y-4)
   */
  tokenAcademyId: number | null;
  /** 로그인 때 고정된 세션의 제품 */
  product: AuthProduct;
  userStatus: UserStatus;
  /** DB `user.system_role` (토큰 값 아님) */
  systemRole: SystemRole;
}

/** `AcademyGuard`(`@AcademyRoles`) 통과 — 활성 학원의 소속이 확인됨 */
export interface AcademyAuthContext extends AuthContext {
  /** 소속을 확인한 활성 학원 id (= `tokenAcademyId`). 학원 범위 쿼리는 이 값만 쓴다 */
  academyId: number;
  memberId: number;
  role: MemberRole;
}

const AUTH_CONTEXT_KEY = Symbol.for('academy-diary.auth-context');

type WithAuth = { [AUTH_CONTEXT_KEY]?: AuthContext | AcademyAuthContext };

export function setAuthContext(request: object, context: AuthContext | AcademyAuthContext): void {
  (request as WithAuth)[AUTH_CONTEXT_KEY] = context;
}

/** 가드를 지나지 않은 요청(`@Public()`)이면 undefined */
export function getAuthContext(request: object): AuthContext | AcademyAuthContext | undefined {
  return (request as WithAuth)[AUTH_CONTEXT_KEY];
}
