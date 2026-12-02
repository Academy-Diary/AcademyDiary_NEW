import { Skeleton, SkeletonGroup } from '@academy/ui';

import styles from './PageSkeleton.module.css';

/** L-S1 페이지 첫 로딩 — 페이지 머리·표 모양 스켈레톤 (라우터가 300ms 지난 뒤에만 보인다) */
export function PageSkeleton() {
  return (
    // 라우터가 이미 300ms를 기다린 뒤 이 컴포넌트를 그리므로 지연 없이 바로 보인다
    <SkeletonGroup isPending delayMs={0} className={styles.root}>
      <div className={styles.head}>
        <Skeleton width="8rem" height="1.75rem" />
        <Skeleton width="18rem" />
      </div>
      <div className={styles.table}>
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className={styles.row}>
            <Skeleton width="6rem" />
            <Skeleton width="10rem" />
            <Skeleton width="4rem" />
          </div>
        ))}
      </div>
    </SkeletonGroup>
  );
}
