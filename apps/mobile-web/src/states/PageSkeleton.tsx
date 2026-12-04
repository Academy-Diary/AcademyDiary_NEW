import { Skeleton, SkeletonGroup } from '@academy/ui';

import styles from './PageSkeleton.module.css';

/** L-S1 페이지 첫 로딩 — 카드 모양 스켈레톤 (라우터가 300ms 지난 뒤에만 보인다) */
export function PageSkeleton() {
  return (
    // 라우터가 이미 300ms를 기다린 뒤 이 컴포넌트를 그리므로 지연 없이 바로 보인다
    <SkeletonGroup isPending delayMs={0} className={styles.root}>
      {[0, 1, 2].map((card) => (
        <div key={card} className={styles.card}>
          <Skeleton width="8rem" height="1.25rem" />
          <Skeleton width="100%" />
          <Skeleton width="60%" />
        </div>
      ))}
    </SkeletonGroup>
  );
}
