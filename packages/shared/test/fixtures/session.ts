/** 01-auth 3.4 세션 응답 예시 그대로. 테스트마다 새 객체를 만든다(변형해도 다른 테스트에 영향 없음) */
export function sessionExample() {
  return {
    user: { id: 12, loginId: 'daon_chief', name: '김다온', status: 'ACTIVE', systemRole: 'USER' },
    product: 'WEB',
    state: 'ACADEMY_PENDING',
    activeAcademy: {
      academyId: 3,
      academyName: '다온수학학원',
      academyStatus: 'PENDING',
      memberId: 45,
      role: 'CHIEF',
      memberStatus: 'ACTIVE',
      rejectReason: null as string | null,
      appliedAt: '2026-12-01T09:30:00.000Z',
      reappliedAt: null as string | null,
      approvalAckRequired: false,
    } as Record<string, unknown> | null,
    memberships: [
      {
        academyId: 3,
        academyName: '다온수학학원',
        academyStatus: 'PENDING',
        memberId: 45,
        role: 'CHIEF',
        memberStatus: 'ACTIVE',
        selectable: true,
      },
      {
        academyId: 7,
        academyName: '한빛영어학원',
        academyStatus: 'APPROVED',
        memberId: 61,
        role: 'TEACHER',
        memberStatus: 'PENDING',
        selectable: false,
      },
    ] as Record<string, unknown>[],
  };
}
export type SessionExample = ReturnType<typeof sessionExample>;
