import type { CSSProperties, ReactNode } from 'react';
import { useDelayedPending } from '../../hooks/useDelayedPending.ts';
import { cx } from '../../utils/cx.ts';
import styles from './Skeleton.module.css';

export interface SkeletonProps {
  /** 숫자는 px, 문자열은 CSS 길이 그대로 (기본: 막대 100%, 원형 40px) */
  width?: number | string;
  /** 숫자는 px, 문자열은 CSS 길이 그대로 (기본: 막대 14px, 원형은 width와 같게) */
  height?: number | string;
  /** 'circle'은 아바타 자리 */
  shape?: 'bar' | 'circle';
  className?: string;
}

/** 실제 콘텐츠 모양의 자리 표시 막대 (design-system 7.14). 장식이므로 스크린리더에 읽히지 않는다 */
export function Skeleton({ width, height, shape = 'bar', className }: SkeletonProps) {
  // 원형은 높이를 따로 주지 않으면 폭과 같게(아바타 자리 — 타원 방지)
  const style: CSSProperties =
    shape === 'circle'
      ? { width: width ?? 40, height: height ?? width ?? 40 }
      : { width: width ?? '100%', height: height ?? 14 };
  return (
    <span
      data-slot="skeleton"
      data-shape={shape}
      aria-hidden="true"
      className={cx(styles.skeleton, className)}
      style={style}
    />
  );
}

export interface SkeletonGroupProps {
  /** 로딩 중인지. 300ms 안에 끝나면 아무것도 그리지 않는다 */
  isPending: boolean;
  /** 스켈레톤 모양 (Skeleton 여러 개) */
  children: ReactNode;
  /** 스크린리더 문구 (기본 "불러오는 중") */
  label?: string;
  /** 지연 시간 (기본 300ms) */
  delayMs?: number;
  className?: string;
}

/**
 * 페이지·목록·카드 첫 로딩 묶음 (7.14). 300ms 넘게 걸릴 때만 스켈레톤을 보이고,
 * 미리 그려 둔 role="status" 영역에 "불러오는 중"을 넣어 스크린리더에 전한다.
 */
export function SkeletonGroup({
  isPending,
  children,
  label = '불러오는 중',
  delayMs,
  className,
}: SkeletonGroupProps) {
  const show = useDelayedPending(isPending, delayMs);
  // status 영역은 처음부터 두고(빈 채), 300ms가 지나 스켈레톤을 보일 때 글자만 넣는다 (QA B-3)
  return (
    <div
      data-slot="skeleton-group"
      data-visible={show || undefined}
      aria-busy={show || undefined}
      className={cx(styles.group, className)}
    >
      <span role="status" className={styles.srOnly}>
        {show ? label : ''}
      </span>
      {show ? children : null}
    </div>
  );
}
