/**
 * 전체 화면 상태 틀 (00-layout 4장 — 학원 단위로 막힌 상태·로그인 자리·시작 오류): 사이드 내비·헤더 없음.
 * 프로토타입 .full: 위 64 막대(로고 자리 + 서비스 이름 + 사용자 이름) + 가운데 카드(폭 560).
 */
import { Avatar, Button } from '@academy/ui';
import { Bookmark } from 'lucide-react';
import type { ReactNode } from 'react';

import styles from './FullPageLayout.module.css';

export function FullPageLayout({
  userName,
  banner,
  onBack,
  children,
}: {
  /** 로그인한 사람 이름 (없으면 표시 안 함) */
  userName?: string | null;
  /** 카드 위 배너 (L-S8 등) */
  banner?: ReactNode;
  /** L-D1 전체 화면: 왼쪽 위 [뒤로] (Tertiary) — 상태 화면으로 돌아감 */
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <span className={styles.logo} aria-hidden="true">
          <Bookmark />
        </span>
        <span className={styles.service}>아카데미 다이어리</span>
        {userName ? (
          <span className={styles.user}>
            <Avatar name={userName} />
            <span className={styles.userName}>{userName}</span>
          </span>
        ) : null}
      </div>
      <main className={styles.body}>
        <div className={styles.column}>
          {onBack ? (
            <div className={styles.back}>
              <Button variant="tertiary" onPress={onBack}>
                뒤로
              </Button>
            </div>
          ) : null}
          {banner}
          <div className={styles.card}>{children}</div>
        </div>
      </main>
    </div>
  );
}
