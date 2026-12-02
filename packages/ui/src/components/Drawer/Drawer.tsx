import type { ReactNode } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { cx } from '../../utils/cx.ts';
import styles from './Drawer.module.css';

export interface DrawerProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** 서랍의 접근성 이름 (예: "메뉴") */
  'aria-label': string;
  children: ReactNode;
  className?: string;
}

/**
 * 왼쪽 오버레이 서랍 (00-layout 2.4 — 웹 768px 미만 "메뉴 열기", 768~1023 레일의 "메뉴 펼치기").
 * 폭은 사이드 내비와 같은 240, 딤 포함. 딤 클릭·Esc로 닫히고, 열려 있는 동안 포커스를 가두며
 * 닫히면 연 버튼으로 포커스가 돌아간다(React Aria Modal).
 */
export function Drawer({
  isOpen,
  onOpenChange,
  'aria-label': ariaLabel,
  children,
  className,
}: DrawerProps) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable
      data-slot="drawer-overlay"
      className={styles.overlay}
    >
      <Modal data-slot="drawer" className={cx(styles.drawer, className)}>
        <Dialog aria-label={ariaLabel} className={styles.dialog}>
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
