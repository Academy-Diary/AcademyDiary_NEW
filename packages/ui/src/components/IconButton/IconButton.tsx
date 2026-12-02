import type { ReactNode } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { useUiProduct } from '../../provider/UiProvider.tsx';
import { cx } from '../../utils/cx.ts';
import { Tooltip, TooltipTrigger } from '../Tooltip/Tooltip.tsx';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<
  AriaButtonProps,
  'children' | 'className' | 'style' | 'render' | 'aria-label' | 'aria-labelledby'
> {
  /** 접근성 이름 (필수 — design-system 1장 원칙 1, 8장). 툴팁 글자로도 쓴다 */
  label: string;
  /** Lucide 아이콘 (24px로 맞춘다) */
  icon: ReactNode;
  /** 아이콘 오른쪽 위 표시 (CountBadge·NewDot — 알림 버튼). 개수는 label에도 넣는다 */
  badge?: ReactNode;
  /**
   * 툴팁 표시. 기본값은 제품별 — UiProvider product="web"이면 true, "mobile"이면 false (툴팁은 웹 전용, 7.17)
   */
  showTooltip?: boolean;
  tooltipPlacement?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

/**
 * 아이콘만 있는 버튼 (design-system 7.1): 웹 40×40(모바일 44×44), aria-label + 툴팁 필수.
 * 웹 헤더의 공통 아이콘(알림·메뉴 열기 등)과 닫기(X)에만 쓴다.
 */
export function IconButton({
  label,
  icon,
  badge,
  showTooltip,
  tooltipPlacement = 'bottom',
  className,
  ...rest
}: IconButtonProps) {
  const product = useUiProduct();
  const withTooltip = showTooltip ?? product === 'web';
  const button = (
    <AriaButton
      {...rest}
      aria-label={label}
      data-slot="icon-button"
      className={cx(styles.button, className)}
    >
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      {badge ? <span className={styles.badge}>{badge}</span> : null}
    </AriaButton>
  );
  if (!withTooltip) return button;
  return (
    // 비활성 버튼에는 툴팁도 열지 않는다
    <TooltipTrigger isDisabled={rest.isDisabled}>
      {button}
      <Tooltip placement={tooltipPlacement}>{label}</Tooltip>
    </TooltipTrigger>
  );
}
