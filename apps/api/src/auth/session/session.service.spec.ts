import { AcademyStatus, AuthProduct, MemberRole, MemberStatus, SessionResponseSchema, SessionState, SystemRole, UserStatus } from '@academy/shared';

import type { Database } from '../../db/database.js';
import { findMembershipsByUser, type SessionUserRecord } from './membership.repository.js';
import type { MembershipRecord } from './session-state.js';
import { SessionService } from './session.service.js';

vi.mock('./membership.repository.js', () => ({ findMembershipsByUser: vi.fn() }));
const findMock = vi.mocked(findMembershipsByUser);

const db = { tag: 'db' } as unknown as Database;
const tx = { tag: 'tx' } as unknown as Database;
const at = new Date('2026-12-01T00:00:00.000Z');

const user: SessionUserRecord = {
  id: 7,
  loginId: 'daon_chief',
  name: '김다온',
  status: UserStatus.ACTIVE,
  systemRole: SystemRole.USER,
  lastWebAcademyId: null,
  lastMobileAcademyId: null,
};

const row = (o: Partial<MembershipRecord>): MembershipRecord => ({
  memberId: 1,
  academyId: 3,
  academyName: '다온수학학원',
  academyStatus: AcademyStatus.PENDING,
  role: MemberRole.CHIEF,
  memberStatus: MemberStatus.ACTIVE,
  joinedAt: at,
  createdAt: at,
  academyApprovalAckedAt: null,
  academyRejectReason: null,
  academyCreatedAt: at,
  academyReappliedAt: null,
  ...o,
});

describe('SessionService', () => {
  const service = new SessionService(db);
  const chief = row({});
  const teacherPending = row({ memberId: 2, academyId: 5, role: MemberRole.TEACHER, memberStatus: MemberStatus.PENDING, joinedAt: null, academyStatus: AcademyStatus.APPROVED, createdAt: new Date('2026-11-01T00:00:00.000Z') });
  const parent = row({ memberId: 3, academyId: 9, role: MemberRole.PARENT, academyStatus: AcademyStatus.APPROVED });

  beforeEach(() => {
    findMock.mockReset();
    findMock.mockResolvedValue([chief, teacherPending, parent]);
  });

  it('aid의 소속으로 state·activeAcademy·목록을 같은 조회 결과로 만든다 (스키마 통과)', async () => {
    const session = await service.buildSession(user, AuthProduct.WEB, 3);
    expect(findMock).toHaveBeenCalledExactlyOnceWith(db, 7);
    expect(session.state).toBe(SessionState.ACADEMY_PENDING);
    expect(session.activeAcademy).toMatchObject({ academyId: 3, role: MemberRole.CHIEF, appliedAt: at.toISOString() });
    expect(session.memberships.map((m) => [m.academyId, m.selectable])).toEqual([
      [3, true],
      [5, false],
    ]);
    expect(session.user).toEqual({ id: 7, loginId: 'daon_chief', name: '김다온', status: 'ACTIVE', systemRole: 'USER' });
    expect(SessionResponseSchema.safeParse(session).success).toBe(true);
  });

  it('다른 제품 역할의 학원이 aid면 MEMBERSHIP_INACTIVE + activeAcademy null (남의 제품 학원 정보 없음)', async () => {
    const session = await service.buildSession(user, AuthProduct.WEB, 9);
    expect(session.state).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(session.activeAcademy).toBeNull();
  });

  it('소속 없는 학원 id가 aid면 MEMBERSHIP_INACTIVE + null', async () => {
    const session = await service.buildSession(user, AuthProduct.WEB, 404);
    expect(session.state).toBe(SessionState.MEMBERSHIP_INACTIVE);
    expect(session.activeAcademy).toBeNull();
  });

  it('aid null → NO_ACADEMY, MOBILE은 그 제품 소속만 목록에', async () => {
    const session = await service.buildSession(user, AuthProduct.MOBILE, null);
    expect(session.state).toBe(SessionState.NO_ACADEMY);
    expect(session.product).toBe(AuthProduct.MOBILE);
    expect(session.memberships.map((m) => m.academyId)).toEqual([9]);
  });

  it('executor를 넘기면 그것으로 조회한다 (트랜잭션)', async () => {
    await service.buildSession(user, AuthProduct.WEB, null, tx);
    expect(findMock).toHaveBeenCalledWith(tx, 7);
    await service.resolveDefaultAcademyId(user, AuthProduct.WEB, tx);
    expect(findMock).toHaveBeenLastCalledWith(tx, 7);
  });

  it('resolveLoginSession: 소속을 한 번만 읽어 기본 학원(2.5)과 그 학원의 세션을 같은 행으로 (QA A4 I-2)', async () => {
    const result = await service.resolveLoginSession({ ...user, lastWebAcademyId: 5 }, AuthProduct.WEB, tx);
    expect(findMock).toHaveBeenCalledExactlyOnceWith(tx, 7);
    expect(result.academyId).toBe(5);
    expect(result.session.state).toBe(SessionState.MEMBERSHIP_PENDING);
    expect(result.session.activeAcademy).toMatchObject({ academyId: 5, memberId: 2, role: MemberRole.TEACHER });
    expect(SessionResponseSchema.safeParse(result.session).success).toBe(true);

    findMock.mockResolvedValueOnce([]);
    expect(await service.resolveLoginSession(user, AuthProduct.MOBILE)).toMatchObject({
      academyId: null,
      session: { state: SessionState.NO_ACADEMY, activeAcademy: null, memberships: [] },
    });
    expect(findMock).toHaveBeenLastCalledWith(db, 7);
  });

  it('resolveDefaultAcademyId: 사용자의 last 값과 소속으로 2.5 규칙을 적용한다', async () => {
    expect(await service.resolveDefaultAcademyId(user, AuthProduct.WEB)).toBe(3);
    expect(await service.resolveDefaultAcademyId({ ...user, lastWebAcademyId: 5 }, AuthProduct.WEB)).toBe(5);
    expect(await service.resolveDefaultAcademyId(user, AuthProduct.MOBILE)).toBe(9);
  });
});
