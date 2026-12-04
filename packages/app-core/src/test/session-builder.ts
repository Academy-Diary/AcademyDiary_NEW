/**
 * 판정 테스트용 세션 만들기 (테스트 전용 — 빌드에서 제외, tsconfig exclude).
 * 픽스처(`mocks/fixtures`)는 MSW 화면 시나리오용이라, 표의 줄마다 필드 하나만 바꿔 보는 테스트는 이것을 쓴다.
 */
import type { ActiveAcademy, SessionMembership, SessionResponse } from '@academy/shared';

export function membership(over: Partial<SessionMembership> = {}): SessionMembership {
  return {
    academyId: 3,
    academyName: '다온수학학원',
    academyStatus: 'APPROVED',
    memberId: 45,
    role: 'CHIEF',
    memberStatus: 'ACTIVE',
    selectable: true,
    ...over,
  };
}

export function activeAcademy(over: Partial<ActiveAcademy> = {}): ActiveAcademy {
  const { selectable: _selectable, ...base } = membership();
  return {
    ...base,
    rejectReason: null,
    appliedAt: null,
    reappliedAt: null,
    approvalAckRequired: false,
    ...over,
  };
}

export function session(over: Partial<SessionResponse> = {}): SessionResponse {
  return {
    user: { id: 1, loginId: 'daon_chief', name: '김다온', status: 'ACTIVE', systemRole: 'USER' },
    product: 'WEB',
    state: 'READY',
    activeAcademy: activeAcademy(),
    memberships: [membership()],
    ...over,
  };
}
