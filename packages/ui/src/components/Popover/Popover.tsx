import type { ReactNode } from 'react';
import {
  Dialog,
  DialogTrigger,
  Popover as AriaPopover,
  type DialogTriggerProps,
  type PopoverProps as AriaPopoverProps,
} from 'react-aria-components';
import { cx } from '../../utils/cx.ts';
import styles from './Popover.module.css';

/** 팝오버 트리거 — 첫 자식 버튼을 누르면 팝오버가 열린다 */
export function PopoverTrigger(props: DialogTriggerProps) {
  return <DialogTrigger {...props} />;
}

export interface PopoverProps extends Omit<
  AriaPopoverProps,
  'children' | 'className' | 'style' | 'render'
> {
  /** 팝오버 내용의 접근성 이름 (예: "알림") — 제목 요소가 없을 때 필수 */
  'aria-label': string;
  children: ReactNode;
  className?: string;
}

/**
 * 떠 있는 패널 (shadow-md, design-system 5.3·7.4 등) — 웹 헤더 알림 목록 패널 등.
 * 안쪽은 Dialog라 Esc·바깥 클릭으로 닫히고, 닫히면 연 버튼으로 포커스가 돌아간다.
 */
export function Popover({
  'aria-label': ariaLabel,
  children,
  className,
  placement = 'bottom end',
  offset = 8,
  ...rest
}: PopoverProps) {
  return (
    <AriaPopover
      {...rest}
      placement={placement}
      offset={offset}
      data-slot="popover"
      className={cx(styles.popover, className)}
    >
      <Dialog aria-label={ariaLabel} className={styles.dialog}>
        {children}
      </Dialog>
    </AriaPopover>
  );
}
