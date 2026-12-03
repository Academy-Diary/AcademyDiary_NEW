// 모바일 진입 판정 (01-auth 3장 모바일 열) — 픽스처로 확인
import { describe, expect, it } from 'vitest';

import { mobileSessions } from '../mocks/fixtures/mobile-session.js';
import { webSessions } from '../mocks/fixtures/session.js';
import {
  canEnterMobileAcademy,
  canEnterWebAcademy,
  isMobileRole,
  mobileMemberships,
} from './session.js';

describe('모바일 세션 판정', () => {
  it('학부모·학생만 모바일 역할', () => {
    expect(isMobileRole('PARENT')).toBe(true);
    expect(isMobileRole('STUDENT')).toBe(true);
    expect(isMobileRole('CHIEF')).toBe(false);
    expect(isMobileRole('TEACHER')).toBe(false);
    expect(isMobileRole(null)).toBe(false);
    expect(isMobileRole(undefined)).toBe(false);
  });

  it('READY + 학부모·학생이면 탭으로 들어간다', () => {
    expect(canEnterMobileAcademy(mobileSessions.parentReady)).toBe(true);
    expect(canEnterMobileAcademy(mobileSessions.studentReady)).toBe(true);
  });

  it('막힌 상태·소속 없음·READY인데 원장 역할(잘못된 데이터)은 들어가지 않는다', () => {
    expect(canEnterMobileAcademy(mobileSessions.studentConsent)).toBe(false);
    expect(canEnterMobileAcademy(mobileSessions.parentSuspended)).toBe(false);
    expect(canEnterMobileAcademy(mobileSessions.mobileNoAcademy)).toBe(false);
    expect(canEnterMobileAcademy(mobileSessions.mobileWrongRole)).toBe(false);
    // 운영자 + 소속 없음 → 모바일에는 운영자 영역이 없다(L-S9)
    expect(canEnterMobileAcademy(mobileSessions.admin)).toBe(false);
  });

  it('소속 해제(MEMBERSHIP_INACTIVE)는 학원명 유무와 관계없이 웹·모바일 모두 들어가지 않는다', () => {
    expect(canEnterMobileAcademy(mobileSessions.parentInactive)).toBe(false);
    expect(canEnterMobileAcademy(mobileSessions.membershipInactiveNull)).toBe(false);
    expect(canEnterWebAcademy(webSessions.teacherInactive)).toBe(false);
    expect(canEnterWebAcademy(webSessions.membershipInactiveNull)).toBe(false);
  });

  it('전환 목록은 모바일 역할 + 반려(REJECTED)·해제(LEFT) 아닌 소속만', () => {
    const session = {
      ...mobileSessions.parentMulti,
      memberships: [
        ...mobileSessions.parentMulti.memberships,
        {
          ...mobileSessions.parentMulti.memberships[0]!,
          academyId: 20,
          memberStatus: 'LEFT' as const,
        },
        {
          ...mobileSessions.parentMulti.memberships[0]!,
          academyId: 22,
          memberStatus: 'REJECTED' as const,
        },
        { ...mobileSessions.parentMulti.memberships[0]!, academyId: 21, role: 'TEACHER' as const },
      ],
    };
    expect(mobileMemberships(session).map((m) => m.academyId)).toEqual([3, 7]);
  });
});
