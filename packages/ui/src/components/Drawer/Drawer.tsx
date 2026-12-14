import type { ReactNode } from 'react';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { cx } from '../../utils/cx.ts';
import { useDimDismiss } from '../../utils/useDimDismiss.ts';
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
 * 보이는 닫기 버튼이 없어 터치 스크린리더용 숨은 닫기 버튼 "{이름} 닫기"를 서랍 맨 앞에 둔다(Tab 순서 밖).
 * React Aria `isDismissable`의 숨은 버튼은 이름이 "무시"로 고정이라 끄고 딤은 직접 처리한다(QA 설계 이슈 결정안 1.3).
 */
export function Drawer({
  isOpen,
  onOpenChange,
  'aria-label': ariaLabel,
  children,
  className,
}: DrawerProps) {
  const dimProps = useDimDismiss(() => onOpenChange(false));
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      {...dimProps}
      data-slot="drawer-overlay"
      className={styles.overlay}
    >
      <Modal data-slot="drawer" className={cx(styles.drawer, className)}>
        <Dialog aria-label={ariaLabel} className={styles.dialog}>
          {/* React Aria DismissButton과 같은 모양(숨김·tabIndex −1) — DismissButton은 RAC가 내보내지 않는다 */}
          <button
            type="button"
            tabIndex={-1}
            aria-label={`${ariaLabel} 닫기`}
            className="u-visually-hidden"
            onClick={() => onOpenChange(false)}
          />
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
