/** 학원 영역 골격 — 활성 학원 역할의 메뉴 (00-layout 2.2) */
import { MemberRole } from '@academy/shared';
import type { ReactNode } from 'react';

import { useSession } from '../hooks/useAppContext.ts';
import { roleMenus, visibleItems } from '../nav/menu-config.ts';
import { AppShell } from './AppShell.tsx';
import type { NavSection } from './NavList.tsx';

/**
 * 등원 기록 메뉴는 원장이 학원 설정에서 등원 출석을 켰을 때만 보인다.
 * 그 설정 값은 아직 어느 API에도 없다(Phase 3-3) → 지금은 숨김. (질문으로 보고)
 */
const CHECKIN_ENABLED = false;

export function AcademyLayout({ children }: { children: ReactNode }) {
  const session = useSession();
  const role = session.activeAcademy?.role ?? null;
  // _app 진입 검사(canEnterWebAcademy)를 통과했으므로 원장 또는 강사다
  const menuRole = role === MemberRole.CHIEF ? MemberRole.CHIEF : MemberRole.TEACHER;
  const menu = roleMenus[menuRole];
  const options = { checkinEnabled: CHECKIN_ENABLED };
  const sections: NavSection[] = menu.groups
    .map((group) => ({ title: group.title, items: visibleItems(menuRole, group.items, options) }))
    .filter((section) => section.items.length > 0);
  const footerItems = visibleItems(menuRole, menu.footer, options);
  return (
    <AppShell
      session={session}
      area="academy"
      sections={sections}
      footer={footerItems.length > 0 ? { title: null, items: footerItems } : null}
      role={role}
    >
      {children}
    </AppShell>
  );
}
