import { useId, type ReactNode } from 'react';
import { cx } from '../../utils/cx.ts';
import styles from './StateScreen.module.css';

export type StateTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export interface StateScreenProps {
  /** Lucide 아이콘 등 (이름은 각 화면 명세 — design-system 7.18) */
  icon: ReactNode;
  /** 아이콘 원 색: 의미색 50 배경 + 아이콘색. 준비 중(L-D1)·빈 상태는 neutral */
  tone?: StateTone;
  /** 제목 위 표시 (예: L-D1 "개발용" 태그) */
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** 보조 정보 (L-S5a 학원명·신청일, L-S6a 반려 사유 상자 등) — 설명 아래 */
  children?: ReactNode;
  /** 버튼 (주 1개 + 보조 1개까지). 모바일은 폭 100%·세로로 쌓고 주 버튼이 위 */
  actions?: ReactNode;
  /** 버튼 아래 줄 (L-S3a 요청 ID 등) */
  footer?: ReactNode;
  /**
   * page: 공통 상태 화면(00-layout 4장 — 아이콘 64, 제목 h2 크기)
   * compact: 빈 상태·패널 안(design-system 7.13 — 아이콘 48, 제목 h3 크기)
   */
  size?: 'page' | 'compact';
  /** 제목 태그 수준 (화면 구조에 맞게). 모양은 size가 정한다 */
  headingLevel?: 1 | 2 | 3;
  className?: string;
}

/** 공통 상태 화면 모양 (00-layout 4장 L-S*·L-D1, design-system 7.13 빈 상태) */
export function StateScreen({
  icon,
  tone = 'neutral',
  eyebrow,
  title,
  description,
  children,
  actions,
  footer,
  size = 'page',
  headingLevel = 2,
  className,
}: StateScreenProps) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      data-slot="state-screen"
      data-size={size}
      aria-labelledby={titleId}
      className={cx(styles.root, className)}
    >
      <span className={styles.icon} data-tone={tone} aria-hidden="true">
        {icon}
      </span>
      {eyebrow ? <div className={styles.eyebrow}>{eyebrow}</div> : null}
      <Heading id={titleId} className={styles.title}>
        {title}
      </Heading>
      {description ? <p className={styles.description}>{description}</p> : null}
      {children ? <div className={styles.extra}>{children}</div> : null}
      {actions ? (
        <div className={styles.actions} data-slot="state-screen-actions">
          {actions}
        </div>
      ) : null}
      {footer ? <div className={styles.footer}>{footer}</div> : null}
    </section>
  );
}
