import type { ReactNode } from 'react';
import {
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  MenuTrigger as AriaMenuTrigger,
  Popover as AriaPopover,
  Separator,
  type MenuItemProps as AriaMenuItemProps,
  type MenuProps as AriaMenuProps,
  type MenuTriggerProps,
  type PopoverProps as AriaPopoverProps,
} from 'react-aria-components';
import { cx } from '../../utils/cx.ts';
import styles from './Menu.module.css';

/** 메뉴 트리거 — 첫 자식 버튼을 누르면 메뉴가 열린다 (화살표 키·Enter·Esc 지원) */
export function MenuTrigger(props: MenuTriggerProps) {
  return <AriaMenuTrigger {...props} />;
}

export interface MenuProps<T extends object> extends Omit<
  AriaMenuProps<T>,
  'className' | 'style' | 'render'
> {
  placement?: AriaPopoverProps['placement'];
  className?: string;
}

/**
 * 드롭다운 메뉴 (design-system 7.17 ⋯ 메뉴, 00-layout 학원 전환·내 계정 메뉴).
 * 항목 높이 웹 40 / 모바일 52. 위험 항목은 맨 아래·구분선 위(MenuSeparator 뒤 isDanger).
 */
export function Menu<T extends object>({
  placement = 'bottom end',
  className,
  ...rest
}: MenuProps<T>) {
  return (
    <AriaPopover
      placement={placement}
      offset={4}
      data-slot="menu-popover"
      className={styles.popover}
    >
      <AriaMenu {...rest} data-slot="menu" className={cx(styles.menu, className)} />
    </AriaPopover>
  );
}

export interface MenuItemProps<T extends object> extends Omit<
  AriaMenuItemProps<T>,
  'className' | 'style' | 'children' | 'render'
> {
  /** 위험 동작(로그아웃·퇴원 처리 등): danger-600 글자 */
  isDanger?: boolean;
  /** 왼쪽 아이콘 (20px) */
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function MenuItem<T extends object>({
  isDanger = false,
  icon,
  children,
  className,
  ...rest
}: MenuItemProps<T>) {
  const textValue = rest.textValue ?? (typeof children === 'string' ? children : undefined);
  return (
    <AriaMenuItem
      {...rest}
      textValue={textValue}
      data-slot="menu-item"
      data-danger={isDanger || undefined}
      className={cx(styles.item, className)}
    >
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </AriaMenuItem>
  );
}

/** 메뉴 구분선 */
export function MenuSeparator() {
  return <Separator data-slot="menu-separator" className={styles.separator} />;
}
