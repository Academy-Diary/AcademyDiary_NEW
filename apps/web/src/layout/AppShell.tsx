/**
 * L-W1 웹 기본 골격 / L-W3 운영자 영역 골격 (00-layout 2.1·2.4·2.5).
 *
 * | 폭 | 사이드 내비 |
 * |---|---|
 * | 1280~ | 펼침 240 |
 * | 1024~1279 | 펼침 240, 사용자가 접으면 레일 72 (선택 기억) |
 * | 768~1023 | 레일 72, 맨 아래 "메뉴 펼치기" → 240 오버레이 서랍 |
 * | ~767 | 숨김, 헤더 왼쪽 "메뉴 열기" → 서랍 |
 */
import type { Session } from '@academy/app-core';
import type { MemberRole } from '@academy/shared';
import { Drawer } from '@academy/ui';
import { useRouterState } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';

import { useNavMode } from '../hooks/useNavMode.ts';
import { useUiStore } from '../stores/ui-store.ts';
import styles from './AppShell.module.css';
import { Header } from './Header.tsx';
import type { NavSection } from './NavList.tsx';
import { SideNav } from './SideNav.tsx';

export function AppShell({
  session,
  area,
  sections,
  footer,
  role,
  children,
}: {
  session: Session;
  area: 'academy' | 'admin';
  sections: NavSection[];
  footer: NavSection | null;
  role: MemberRole | null;
  children: ReactNode;
}) {
  const { mode, canCollapse } = useNavMode();
  const setNavCollapsed = useUiStore((s) => s.setNavCollapsed);
  const drawerOpen = useUiStore((s) => s.drawerOpen);
  const setDrawerOpen = useUiStore((s) => s.setDrawerOpen);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // 헤더 그림자: 어느 경로에서 스크롤했는지 함께 기억 → 경로가 바뀌면 자동으로 false (effect 안 setState 없이)
  const [scroll, setScroll] = useState({ path: pathname, scrolled: false });
  const scrolled = scroll.path === pathname && scroll.scrolled;

  // 서랍은 레일·숨김 폭에서만. 펼침 폭이 되거나 경로가 바뀌면 닫는다
  useEffect(() => {
    if (mode === 'full') setDrawerOpen(false);
  }, [mode, setDrawerOpen]);
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname, setDrawerOpen]);

  let toggle: { kind: 'collapse' | 'expand'; onPress: () => void } | undefined;
  if (mode === 'full' && canCollapse)
    toggle = { kind: 'collapse', onPress: () => setNavCollapsed(true) };
  if (mode === 'rail') {
    toggle = canCollapse
      ? { kind: 'expand', onPress: () => setNavCollapsed(false) }
      : { kind: 'expand', onPress: () => setDrawerOpen(true) };
  }

  return (
    <div className={styles.shell} data-area={area}>
      {area === 'admin' ? <div className={styles.adminStrip}>운영자 모드</div> : null}
      <div className={styles.body}>
        {mode !== 'none' ? (
          <SideNav
            session={session}
            area={area}
            sections={sections}
            footer={footer}
            role={role}
            variant={mode}
            toggle={toggle}
          />
        ) : null}
        <div
          className={styles.main}
          data-nav={mode}
          // 라우터 scrollToTopSelectors 대상 (router.tsx MAIN_SCROLL_SELECTOR)
          data-scroll-container="main"
          onScroll={(event) => {
            const next = event.currentTarget.scrollTop > 0;
            if (next !== scrolled) setScroll({ path: pathname, scrolled: next });
          }}
        >
          <Header
            session={session}
            area={area}
            scrolled={scrolled}
            onOpenMenu={mode === 'none' ? () => setDrawerOpen(true) : undefined}
          />
          <main className={styles.content} id="main-content">
            {children}
          </main>
        </div>
      </div>
      {mode !== 'full' ? (
        <Drawer isOpen={drawerOpen} onOpenChange={setDrawerOpen} aria-label="메뉴">
          <SideNav
            session={session}
            area={area}
            sections={sections}
            footer={footer}
            role={role}
            variant="full"
            onNavigate={() => setDrawerOpen(false)}
            inDrawer
          />
        </Drawer>
      ) : null}
    </div>
  );
}
