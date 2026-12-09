/**
 * D2 시드 대조표(`SAMPLE_USERS[].expected`) ↔ 판정 함수 — QA A4 Y-3(D2 Y-4에서 넘김).
 * 시드 계정으로 로그인했을 때의 기대 state를 frontend·tester·사용자가 상태 화면 확인 기준으로 쓴다
 * → 판정 규칙이나 시드가 바뀌어 둘이 어긋나면 여기서 실패한다.
 *
 * 변환은 시드(`seed.ts`)가 넣는 값과 같게: 신청 = `created_at`, 합류 = `joined_at`(n일 전), `last_*`는 넣지 않음(null),
 * 학원 신청 = `SAMPLE_TIMELINE.academyCreated`일 전. id는 학원·소속이 겹치지 않게 다른 범위.
 */
import type { AuthProduct } from '@academy/shared';

import { SAMPLE_ACADEMIES, SAMPLE_TIMELINE, SAMPLE_USERS, type SampleUser } from '../../db/seed/sample-data.js';
import { computeSessionState, findMembership, type MembershipRecord, selectDefaultAcademyId } from './session-state.js';

const NOW = Date.UTC(2026, 11, 9);
const ago = (days: number) => new Date(NOW - days * 86_400_000);

function toRecords(user: SampleUser): MembershipRecord[] {
  return user.memberships.map((m, i) => {
    const index = SAMPLE_ACADEMIES.findIndex((a) => a.key === m.academy);
    const academy = SAMPLE_ACADEMIES[index]!;
    return {
      memberId: 2001 + i,
      academyId: 1001 + index,
      academyName: academy.name,
      academyStatus: academy.status,
      role: m.role,
      memberStatus: m.status,
      joinedAt: m.joinedDaysAgo === undefined ? null : ago(m.joinedDaysAgo),
      createdAt: ago(m.appliedDaysAgo),
      academyApprovalAckedAt: m.approvalAcked ? ago(SAMPLE_TIMELINE.chiefApprovalAcked) : null,
      academyRejectReason: academy.rejectReason ?? null,
      academyCreatedAt: ago(SAMPLE_TIMELINE.academyCreated),
      academyReappliedAt: null,
    };
  });
}

const cases = SAMPLE_USERS.flatMap((user) =>
  Object.entries(user.expected).map(([product, state]) => [user.loginId, product as AuthProduct, state, user] as const),
);

describe('D2 시드 기대 state ↔ 판정 함수', () => {
  it('대조할 경우가 있다 (시드 15계정)', () => {
    expect(cases.length).toBeGreaterThanOrEqual(SAMPLE_USERS.length);
  });

  it.each(cases)('%s · %s → %s', (_, product, expected, user) => {
    const memberships = toRecords(user);
    const academyId = selectDefaultAcademyId(product, { lastWebAcademyId: null, lastMobileAcademyId: null }, memberships);
    const membership = findMembership(memberships, academyId);
    expect(computeSessionState({ product, userStatus: user.status, academyId, membership })).toBe(expected);
  });
});
