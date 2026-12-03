/** 웹 헤더 (00-layout 2.1): 높이 64, 왼쪽 경로(최상위 메뉴에서는 생략) / 오른쪽 알림·내 계정. 768px 미만은 왼쪽 "메뉴" 버튼 */
import type { SessionResponse } from '@academy/shared';
import { IconButton } from '@academy/ui';
import { Menu as MenuIcon } from 'lucide-react';

import { AccountMenu } from './AccountMenu.tsx';
import styles from './Header.module.css';
import { NotificationButton } from './NotificationButton.tsx';

export function Header({
  session,
  area,
  scrolled,
  onOpenMenu,
}: {
  session: SessionResponse;
  area: 'academy' | 'admin';
  /** 콘텐츠가 스크롤되면 shadow-sm */
  scrolled: boolean;
  /** 768px 미만: 서랍 열기 버튼 */
  onOpenMenu?: () => void;
}) {
  return (
    <header className={styles.header} data-scrolled={scrolled || undefined}>
      {onOpenMenu ? (
        <IconButton
          label="메뉴 열기"
          icon={<MenuIcon />}
          onPress={onOpenMenu}
          showTooltip={false}
        />
      ) : null}
      {/* 경로(breadcrumb)는 하위 화면이 생기는 기능 설계부터 — 0-5는 최상위 메뉴만 있어 생략 */}
      <div className={styles.spacer} />
      <div className={styles.actions}>
        <NotificationButton />
        <AccountMenu session={session} area={area} />
      </div>
    </header>
  );
}
