/**
 * 탭 화면 틀 (L-M1) — C1은 콘텐츠 영역만. 상단 바(L-M1)·셸 밖 대체 탭 바·안전 영역은 다음 단계(C2)에서 더한다.
 */
import type { ReactNode } from 'react';

import styles from './AcademyLayout.module.css';

export function AcademyLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main-content" className={styles.content}>
      {children}
    </main>
  );
}
