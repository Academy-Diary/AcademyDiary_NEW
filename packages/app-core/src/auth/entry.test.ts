// 진입 판정 (01-auth 화면 3장 표 1~12, 웹·모바일 열)
import { describe, expect, it } from 'vitest';

import { activeAcademy, membership, session } from '../test/session-builder.js';
import { resolveEntry } from './entry.js';

const ADMIN_USER = {
  id: 1,
  loginId: 'admin',
  name: '운영자',
  status: 'ACTIVE',
  systemRole: 'ADMIN',
} as const;

const noAcademy = { state: 'NO_ACADEMY' as const, activeAcademy: null, memberships: [] };

describe('진입 판정 — 웹', () => {
  it('1 운영자 ∧ NO_ACADEMY → 운영자 영역', () => {
    expect(resolveEntry(session({ user: ADMIN_USER, ...noAcademy }), 'WEB')).toEqual({
      kind: 'admin',
    });
  });

  it('2 운영자 ∧ 웹 소속 있음 → 상태와 무관하게 운영자 영역', () => {
    expect(resolveEntry(session({ user: ADMIN_USER }), 'WEB')).toEqual({ kind: 'admin' });
    expect(resolveEntry(session({ user: ADMIN_USER, state: 'ACADEMY_PENDING' }), 'WEB')).toEqual({
      kind: 'admin',
    });
    // 목록 밖(LEFT)이지만 활성 학원이 웹 역할이면 웹 소속 있음
    expect(
      resolveEntry(
        session({ user: ADMIN_USER, state: 'MEMBERSHIP_INACTIVE', memberships: [] }),
        'WEB',
      ),
    ).toEqual({ kind: 'admin' });
  });

  it('2 목록 경로: 활성 학원 없이 목록에만 웹 소속 → 운영자 영역, 학부모 소속만 → 아래 판정 (QA Y-2)', () => {
    const inactive = {
      user: ADMIN_USER,
      state: 'MEMBERSHIP_INACTIVE' as const,
      activeAcademy: null,
    };
    expect(
      resolveEntry(session({ ...inactive, memberships: [membership({ role: 'TEACHER' })] }), 'WEB'),
    ).toEqual({ kind: 'admin' });
    expect(
      resolveEntry(session({ ...inactive, memberships: [membership({ role: 'PARENT' })] }), 'WEB'),
    ).toEqual({ kind: 'status', screen: 'L-S6d' });
  });

  it('운영자인데 웹 소속이 하나도 없고 NO_ACADEMY도 아님(방어) → 아래 판정을 따른다', () => {
    expect(
      resolveEntry(
        session({
          user: ADMIN_USER,
          state: 'MEMBERSHIP_INACTIVE',
          activeAcademy: null,
          memberships: [],
        }),
        'WEB',
      ),
    ).toEqual({ kind: 'status', screen: 'L-S6d' });
  });

  it.each([
    ['CONSENT_PENDING', 'L-S9'], // 3 웹에서는 나오지 않음 → 방어
    ['NO_ACADEMY', 'L-S9'],
    ['MEMBERSHIP_INACTIVE', 'L-S6d'],
    ['ACADEMY_SUSPENDED', 'L-S6c'],
    ['ACADEMY_REJECTED', 'L-S6a'],
    ['ACADEMY_PENDING', 'L-S5a'],
    ['MEMBERSHIP_REJECTED', 'L-S6b'],
    ['MEMBERSHIP_PENDING', 'L-S5b'],
  ] as const)('%s → %s', (state, screen) => {
    expect(resolveEntry(session({ state }), 'WEB')).toEqual({ kind: 'status', screen });
  });

  it('11 READY ∧ approvalAckRequired → 승인 확인(L-S5d)', () => {
    const s = session({ activeAcademy: activeAcademy({ approvalAckRequired: true }) });
    expect(resolveEntry(s, 'WEB')).toEqual({ kind: 'ack' });
  });

  it('12 READY → 역할별 첫 화면', () => {
    expect(resolveEntry(session(), 'WEB')).toEqual({ kind: 'first', role: 'CHIEF' });
    const teacher = session({ activeAcademy: activeAcademy({ role: 'TEACHER' }) });
    expect(resolveEntry(teacher, 'WEB')).toEqual({ kind: 'first', role: 'TEACHER' });
  });

  it('READY인데 활성 학원 없음·학부모 역할(잘못된 데이터) → L-S9', () => {
    expect(resolveEntry(session({ activeAcademy: null }), 'WEB')).toEqual({
      kind: 'status',
      screen: 'L-S9',
    });
    const parent = session({
      activeAcademy: activeAcademy({ role: 'PARENT', approvalAckRequired: true }),
    });
    expect(resolveEntry(parent, 'WEB')).toEqual({ kind: 'status', screen: 'L-S9' });
  });

  it('알 수 없는 state(스키마 밖) → L-S9', () => {
    const s = { ...session(), state: 'SOMETHING_NEW' } as unknown as ReturnType<typeof session>;
    expect(resolveEntry(s, 'WEB')).toEqual({ kind: 'status', screen: 'L-S9' });
  });
});

describe('진입 판정 — 모바일', () => {
  const parentActive = activeAcademy({ role: 'PARENT' });
  const parent = (over: Parameters<typeof session>[0] = {}) =>
    session({
      product: 'MOBILE',
      activeAcademy: parentActive,
      memberships: [membership({ role: 'PARENT' })],
      ...over,
    });

  it('1 운영자 ∧ NO_ACADEMY → L-S9 모바일(운영자는 웹 전용)', () => {
    expect(resolveEntry(parent({ user: ADMIN_USER, ...noAcademy }), 'MOBILE')).toEqual({
      kind: 'status',
      screen: 'L-S9',
    });
  });

  it('2 운영자 줄은 모바일에 없다 → 학부모 소속이면 그대로 첫 탭', () => {
    expect(resolveEntry(parent({ user: ADMIN_USER }), 'MOBILE')).toEqual({
      kind: 'first',
      role: 'PARENT',
    });
  });

  it.each([
    ['CONSENT_PENDING', 'L-S5c'],
    ['NO_ACADEMY', 'L-S9'],
    ['MEMBERSHIP_INACTIVE', 'L-S6d'],
    ['ACADEMY_SUSPENDED', 'L-S6c'],
    // 7~10 원장·강사 전용 상태가 모바일에 오면(방어) L-S9
    ['ACADEMY_REJECTED', 'L-S9'],
    ['ACADEMY_PENDING', 'L-S9'],
    ['MEMBERSHIP_REJECTED', 'L-S9'],
    ['MEMBERSHIP_PENDING', 'L-S9'],
  ] as const)('%s → %s', (state, screen) => {
    expect(resolveEntry(parent({ state }), 'MOBILE')).toEqual({ kind: 'status', screen });
  });

  it('11 승인 확인은 모바일에 없다 → 첫 탭', () => {
    const s = parent({
      activeAcademy: activeAcademy({ role: 'PARENT', approvalAckRequired: true }),
    });
    expect(resolveEntry(s, 'MOBILE')).toEqual({ kind: 'first', role: 'PARENT' });
  });

  it('12 READY → 학부모·학생 첫 탭', () => {
    expect(resolveEntry(parent(), 'MOBILE')).toEqual({ kind: 'first', role: 'PARENT' });
    const student = parent({ activeAcademy: activeAcademy({ role: 'STUDENT' }) });
    expect(resolveEntry(student, 'MOBILE')).toEqual({ kind: 'first', role: 'STUDENT' });
  });

  it('READY인데 원장 역할(잘못된 데이터) → L-S9', () => {
    expect(resolveEntry(parent({ activeAcademy: activeAcademy() }), 'MOBILE')).toEqual({
      kind: 'status',
      screen: 'L-S9',
    });
  });
});
