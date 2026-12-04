/**
 * 모바일 전체 화면 틀 (00-layout 4장 — 학원 단위로 막힌 상태·로그인 자리·시작 오류):
 * 상단 바·탭 바 없이 neutral-50 배경 + 가운데 정렬(프로토타입 mobile-layout `.fullstate`). 안전 영역은 웹이 처리(셸 안에서는 0).
 */
import { Button } from '@academy/ui';
import type { ReactNode } from 'react';

import styles from './FullPageLayout.module.css';

export function FullPageLayout({
  banner,
  onBack,
  children,
}: {
  /** 위 배너 (L-S8 등) */
  banner?: ReactNode;
  /** L-D1 전체 화면: 왼쪽 위 [뒤로] (Tertiary) — 상태 화면으로 돌아감 */
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      {onBack ? (
        <div className={styles.back}>
          <Button variant="tertiary" onPress={onBack}>
            뒤로
          </Button>
        </div>
      ) : null}
      {banner}
      <main className={styles.body}>{children}</main>
    </div>
  );
}
