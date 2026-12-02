import type { ReactNode } from 'react';
import { cx } from '../../utils/cx.ts';
import styles from './Badge.module.css';

/**
 * 상태 배지 색 (design-system 6.1·7.7).
 * outline = 아직 남에게 보이지 않는 작성 중 상태(점선), brand-outline = AI 표식(실선, 6.3 예외·3.3)
 */
export type BadgeTone =
  'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'outline' | 'brand-outline';

export interface BadgeProps {
  tone: BadgeTone;
  /** 왼쪽 아이콘 (선택, 12~14px). 색만으로 구분하지 않도록 라벨은 항상 글자 (원칙 2) */
  icon?: ReactNode;
  /** 상태 라벨 — 6장 표의 문구를 그대로 */
  children: ReactNode;
  className?: string;
}

/** 상태 배지 (7.7). radius-full, 의미색 50 배경 + 700 글자 */
export function Badge({ tone, icon, children, className }: BadgeProps) {
  return (
    <span data-slot="badge" data-tone={tone} className={cx(styles.badge, className)}>
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </span>
  );
}

export interface TagProps {
  /**
   * neutral: 역할·분류 태그(원장·강사·서비스 알림·개발용 — 6.7, 00-layout L-D1)
   * brand: "나"를 가리키는 구분 표식("내 담당" — 6.3)
   */
  variant?: 'neutral' | 'brand';
  children: ReactNode;
  className?: string;
}

/** 역할·분류 태그 (7.7). radius-sm 사각, 상태가 아니므로 의미색을 쓰지 않는다 */
export function Tag({ variant = 'neutral', children, className }: TagProps) {
  return (
    <span data-slot="tag" data-variant={variant} className={cx(styles.tag, className)}>
      {children}
    </span>
  );
}

export interface CountBadgeProps {
  /** 0 이하이거나 숫자가 아니면 그리지 않는다 */
  count: number;
  /** 이 값을 넘으면 "99+" (7.7) */
  max?: number;
  className?: string;
}

/** 숫자 배지 (알림 수, 7.7). 읽을 이름은 붙는 버튼의 aria-label에 넣는다 → 장식 */
export function CountBadge({ count, max = 99, className }: CountBadgeProps) {
  if (!Number.isFinite(count) || count <= 0) return null;
  const text = count > max ? `${max}+` : String(Math.floor(count));
  return (
    <span data-slot="count-badge" aria-hidden="true" className={cx(styles.count, className)}>
      {text}
    </span>
  );
}

export interface NewDotProps {
  /** 스크린리더 문구 (예: "새 알림 있음"). 없으면 장식 */
  label?: string;
  className?: string;
}

/** 새 항목 점 (8px danger-600 원, 7.7) */
export function NewDot({ label, className }: NewDotProps) {
  return label ? (
    <span data-slot="new-dot" role="img" aria-label={label} className={cx(styles.dot, className)} />
  ) : (
    <span data-slot="new-dot" aria-hidden="true" className={cx(styles.dot, className)} />
  );
}
