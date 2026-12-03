import { describe, expect, it } from 'vitest';

import { SessionResponseSchema, SessionState } from '../src/api/common/index.js';
import { type SessionExample, sessionExample } from './fixtures/session.js';

describe('SessionState', () => {
  it('01-auth 2.4 표의 값과 우선순위 순서 (MEMBERSHIP_INACTIVE는 NO_ACADEMY 다음)', () => {
    expect(Object.values(SessionState)).toEqual([
      'CONSENT_PENDING',
      'NO_ACADEMY',
      'MEMBERSHIP_INACTIVE',
      'ACADEMY_SUSPENDED',
      'ACADEMY_REJECTED',
      'ACADEMY_PENDING',
      'MEMBERSHIP_REJECTED',
      'MEMBERSHIP_PENDING',
      'READY',
    ]);
  });
});

describe('SessionResponseSchema (01-auth 3.4)', () => {
  it('명세 예시(원장 대기 학원 selectable true + 강사 대기 false)를 그대로 통과시킨다', () => {
    const body = sessionExample();
    expect(SessionResponseSchema.parse(body)).toEqual(body);
  });

  it('activeAcademy: null·빈 memberships를 받는다 (NO_ACADEMY)', () => {
    const body = { ...sessionExample(), state: 'NO_ACADEMY', activeAcademy: null, memberships: [] };
    expect(SessionResponseSchema.parse(body)).toEqual(body);
  });

  it('MEMBERSHIP_INACTIVE + activeAcademy.memberStatus LEFT를 받는다', () => {
    const body = sessionExample();
    body.state = 'MEMBERSHIP_INACTIVE';
    Object.assign(body.activeAcademy!, { academyStatus: 'APPROVED', role: 'TEACHER', memberStatus: 'LEFT' });
    expect(SessionResponseSchema.parse(body).activeAcademy?.memberStatus).toBe('LEFT');
  });

  it('원장 반려 학원의 rejectReason·reappliedAt 값을 받는다', () => {
    const body = sessionExample();
    Object.assign(body.activeAcademy!, {
      academyStatus: 'REJECTED',
      rejectReason: '사업자 정보를 확인할 수 없어요.',
      reappliedAt: '2026-12-02T01:00:00.000Z',
    });
    expect(SessionResponseSchema.parse(body).activeAcademy).toEqual(body.activeAcademy);
  });

  it('스키마에 없는 필드는 버린다 (DB 행을 그대로 넘겨도 비밀값이 나가지 않음)', () => {
    const body = sessionExample();
    const expectedUser = { ...body.user };
    Object.assign(body.user, { passwordHash: '$argon2id$v=19$…', email: 'a@b.c' });
    Object.assign(body.activeAcademy!, { selectable: true });
    const parsed = SessionResponseSchema.parse(body);
    expect(parsed.user).toEqual(expectedUser);
    expect(parsed.activeAcademy).not.toHaveProperty('selectable');
  });

  it.each<[string, (b: SessionExample) => void]>([
    ['memberships[].selectable 누락', (b) => delete b.memberships[0]!.selectable],
    ['activeAcademy.approvalAckRequired 누락', (b) => delete b.activeAcademy!.approvalAckRequired],
    ['activeAcademy.rejectReason 누락(null로 줘야 함)', (b) => delete b.activeAcademy!.rejectReason],
    ['activeAcademy 키 누락(null로 줘야 함)', (b) => delete (b as Partial<SessionExample>).activeAcademy],
    ['모르는 state', (b) => void (b.state = 'UNKNOWN')],
    ['모르는 product', (b) => void (b.product = 'DESKTOP')],
    ['모르는 role', (b) => void (b.memberships[0]!.role = 'ADMIN')],
    ['문자열 id', (b) => void Object.assign(b.user, { id: '12' })],
    ['0 이하 id', (b) => void (b.memberships[0]!.memberId = 0)],
    ['오프셋 있는 시각(응답은 UTC Z)', (b) => void (b.activeAcademy!.appliedAt = '2026-12-01T18:30:00.000+09:00')],
  ])('%s → 거부', (_name, mutate) => {
    const body = sessionExample();
    mutate(body);
    expect(SessionResponseSchema.safeParse(body).success).toBe(false);
  });
});
