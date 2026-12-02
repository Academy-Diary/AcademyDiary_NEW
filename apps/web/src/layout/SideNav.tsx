/**
 * 사이드 내비 — 펼침 240 / 레일 72 / 서랍 안 (00-layout 2.1·2.4·2.5).
 * 맨 위: 학원 전환(운영자 영역은 "운영자" 표시), 가운데: 메뉴 그룹(넘치면 내비 안에서만 스크롤), 맨 아래: 학원 설정·접기/펼치기.
 */
import type { Session } from '@academy/app-core';
import type { MemberRole } from '@academy/shared';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Pressable } from '@academy/ui';

import { AcademySwitcher } from './AcademySwitcher.tsx';
import { NavList, type NavSection } from './NavList.tsx';
import styles from './SideNav.module.css';

export interface SideNavProps {
  session: Session;
  area: 'academy' | 'admin';
  sections: NavSection[];
  footer: NavSection | null;
  role: MemberRole | null;
  variant: 'full' | 'rail';
  /** 맨 아래 접기(펼침 상태, 1024~1279) / 펼치기(레일) 버튼 */
  toggle?: { kind: 'collapse' | 'expand'; onPress: () => void };
  /** 서랍 안에서 메뉴를 누르면 닫기 */
  onNavigate?: () => void;
  /** 서랍 안이면 aside 대신 div (서랍이 이미 대화상자) */
  inDrawer?: boolean;
}

export function SideNav({
  session,
  area,
  sections,
  footer,
  role,
  variant,
  toggle,
  onNavigate,
  inDrawer = false,
}: SideNavProps) {
  const Root = inDrawer ? 'div' : 'aside';
  return (
    <Root className={styles.side} data-variant={variant}>
      <div className={styles.top}>
        {area === 'admin' ? (
          <div className={styles.adminLabel}>{variant === 'rail' ? '운영' : '운영자'}</div>
        ) : (
          <AcademySwitcher session={session} variant={variant} onNavigate={onNavigate} />
        )}
      </div>
      <div className={styles.scroll}>
        <NavList
          sections={sections}
          role={role}
          variant={variant}
          onNavigate={onNavigate}
          label="메뉴"
        />
      </div>
      {footer || toggle ? (
        <div className={styles.bottom}>
          {footer ? (
            <NavList
              sections={[footer]}
              role={role}
              variant={variant}
              onNavigate={onNavigate}
              label="설정 메뉴"
            />
          ) : null}
          {toggle ? (
            <Pressable className={styles.toggle} onPress={toggle.onPress}>
              {toggle.kind === 'collapse' ? (
                <PanelLeftClose aria-hidden="true" />
              ) : (
                <PanelLeftOpen aria-hidden="true" />
              )}
              <span>{toggle.kind === 'collapse' ? '메뉴 접기' : '메뉴 펼치기'}</span>
            </Pressable>
          ) : null}
        </div>
      ) : null}
    </Root>
  );
}
