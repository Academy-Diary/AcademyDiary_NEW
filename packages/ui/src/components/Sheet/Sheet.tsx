import type { ReactNode } from 'react';
import {
  Button as AriaButton,
  Heading,
  Sheet as AriaSheet,
  SheetBackdrop,
  SheetContent,
  SheetOverlay,
  SheetTrigger as AriaSheetTrigger,
  type SheetTriggerProps,
} from 'react-aria-components';
import { X } from 'lucide-react';
import { cx } from '../../utils/cx.ts';
import styles from './Sheet.module.css';

/** 바텀시트 트리거 — 첫 자식 버튼을 누르면 시트가 열린다 */
export function SheetTrigger(props: SheetTriggerProps) {
  return <AriaSheetTrigger {...props} />;
}

export interface SheetProps {
  /** 제어 모드: 열림 여부 (SheetTrigger 없이 쓸 때) */
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  /** 시트 제목 (h2 크기) — 대화상자 이름으로도 쓰인다 */
  title: ReactNode;
  children: ReactNode;
  /** 하단 버튼 영역 (안전 영역 위) */
  footer?: ReactNode;
  /** 닫기 버튼 이름 (기본 "닫기") */
  closeLabel?: string;
  className?: string;
}

/**
 * 모바일 바텀시트 (design-system 7.9, 00-layout L-M3 학원 전환).
 * 손잡이(36×4) + 제목 + 닫기(X 44×44) / 본문 / 하단 버튼.
 * 닫기: X, 아래로 끌기, 딤 터치, Esc. 포커스 가두기·닫힌 뒤 연 버튼으로 복귀는 React Aria가 처리.
 * (Android 뒤로가기는 셸 연동 — 0-5 C 단계)
 */
export function Sheet({
  isOpen,
  onOpenChange,
  title,
  children,
  footer,
  closeLabel = '닫기',
  className,
}: SheetProps) {
  return (
    <SheetOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      position="bottom"
      data-slot="sheet-overlay"
      className={styles.overlay}
    >
      <SheetBackdrop className={styles.backdrop} />
      <AriaSheet data-slot="sheet" className={cx(styles.sheet, className)}>
        <SheetContent className={styles.content} data-has-footer={footer ? true : undefined}>
          <div className={styles.handle} aria-hidden="true" />
          <div className={styles.header}>
            <Heading slot="title" className={styles.title}>
              {title}
            </Heading>
            <AriaButton slot="close" aria-label={closeLabel} className={styles.close}>
              <X aria-hidden="true" />
            </AriaButton>
          </div>
          <div className={styles.body}>{children}</div>
          {footer ? <div className={styles.footer}>{footer}</div> : null}
        </SheetContent>
      </AriaSheet>
    </SheetOverlay>
  );
}
