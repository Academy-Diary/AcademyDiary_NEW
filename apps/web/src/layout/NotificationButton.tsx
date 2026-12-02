/**
 * 헤더 알림 버튼(40×40) + 패널(폭 360, 최대 높이 480) — 00-layout 2.6. 목록 내용은 1-2 → 패널 안 L-D1(작게).
 */
import { IconButton, Popover, PopoverTrigger } from '@academy/ui';
import { Bell } from 'lucide-react';

import { NOTIFICATIONS_PREPARING } from '../nav/preparing.ts';
import { PreparingState } from '../states/PreparingState.tsx';
import styles from './Header.module.css';

export function NotificationButton() {
  return (
    <PopoverTrigger>
      <IconButton label="알림" icon={<Bell />} />
      <Popover aria-label="알림" placement="bottom end" className={styles.notificationPanel}>
        <PreparingState
          size="compact"
          headingLevel={2}
          name={NOTIFICATIONS_PREPARING.name}
          phase={NOTIFICATIONS_PREPARING.phase}
        />
      </Popover>
    </PopoverTrigger>
  );
}
