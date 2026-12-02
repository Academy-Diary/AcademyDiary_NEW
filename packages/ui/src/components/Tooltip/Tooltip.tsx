import type { ReactNode } from 'react';
import {
  OverlayArrow,
  Tooltip as AriaTooltip,
  TooltipTrigger as AriaTooltipTrigger,
  type TooltipProps as AriaTooltipProps,
  type TooltipTriggerComponentProps,
} from 'react-aria-components';
import { cx } from '../../utils/cx.ts';
import styles from './Tooltip.module.css';

/** 마우스를 올리고 열릴 때까지 (design-system 7.17). React Aria 기본값은 1500ms */
export const TOOLTIP_DELAY_MS = 500;
/** 벗어나면 즉시 닫힘 (7.17). React Aria 기본값은 500ms */
export const TOOLTIP_CLOSE_DELAY_MS = 0;

/**
 * 툴팁 트리거 — 첫 자식(포커스 가능한 요소)에 hover·키보드 포커스 시 툴팁을 연결한다.
 * hover는 500ms 뒤 열리고 벗어나면 즉시 닫힌다. 키보드 포커스는 지연 없이 열린다(React Aria 동작).
 * 툴팁 하나가 열린 직후 옆 트리거로 옮기면 지연 없이 열린다(React Aria 기본 동작 유지).
 */
export function TooltipTrigger({
  delay = TOOLTIP_DELAY_MS,
  closeDelay = TOOLTIP_CLOSE_DELAY_MS,
  ...rest
}: TooltipTriggerComponentProps) {
  return <AriaTooltipTrigger {...rest} delay={delay} closeDelay={closeDelay} />;
}

export interface TooltipProps extends Omit<AriaTooltipProps, 'children' | 'className' | 'style'> {
  children: ReactNode;
  className?: string;
}

/**
 * 툴팁 (design-system 7.17): 웹 전용, neutral-800 배경, 13px.
 * 필수 정보를 툴팁에만 두지 않는다 — 아이콘 버튼의 이름(aria-label)을 눈으로 보여주는 용도.
 */
export function Tooltip({
  children,
  className,
  placement = 'bottom',
  offset = 8,
  ...rest
}: TooltipProps) {
  return (
    <AriaTooltip
      {...rest}
      placement={placement}
      offset={offset}
      data-slot="tooltip"
      className={cx(styles.tooltip, className)}
    >
      <OverlayArrow className={styles.arrow}>
        <svg width={10} height={5} viewBox="0 0 10 5" aria-hidden="true">
          <path d="M0 0 L5 5 L10 0" />
        </svg>
      </OverlayArrow>
      {children}
    </AriaTooltip>
  );
}
