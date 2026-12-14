import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay, Text } from 'react-aria-components';
import { cx } from '../../utils/cx.ts';
import { useDimDismiss } from '../../utils/useDimDismiss.ts';
import styles from './Dialog.module.css';

export interface DialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** 제목(h2) — 질문으로 쓴다 (예: "로그아웃할까요?") */
  title: ReactNode;
  /** 본문 — 결과를 구체적으로 (되돌릴 수 없으면 "되돌릴 수 없어요") */
  children: ReactNode;
  /**
   * 버튼 [보조] [주] 순서 — 웹은 오른쪽 정렬, 모바일은 가로 2개(1/3 · 2/3).
   * 보조 [취소]는 `slot="close"`를 주면 누를 때 닫힌다. 주 버튼은 동작 이름, 위험 동작이면 danger.
   */
  actions: ReactNode;
  className?: string;
}

/**
 * 확인 대화상자 (design-system 7.10, U1 결정안 2.5·4.2·5장). 웹 sm 400 / 모바일 가운데 화면 −40·최대 440(--dialog-*).
 * 닫기(X)도 숨은 닫기 버튼도 없음(QA 설계 이슈 결정안 1.2 — React Aria `isDismissable` 대신 딤을 직접 처리) — [취소]·Esc·딤 모두 취소. `alertdialog`: 제목 = 이름, 본문 = 설명. 열리면 대화상자 자체에 포커스
 * (Enter로 주 동작이 바로 실행되지 않게), Tab 첫 순서는 [취소]. 포커스 가두기·복귀·바깥 inert(대체: aria-hidden)는 React Aria.
 */
export function Dialog({ isOpen, onOpenChange, title, children, actions, className }: DialogProps) {
  const dimProps = useDimDismiss(() => onOpenChange(false));
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      {...dimProps}
      data-slot="dialog-overlay"
      className={styles.overlay}
    >
      <Modal data-slot="dialog" className={cx(styles.modal, className)}>
        <AriaDialog role="alertdialog" className={styles.dialog}>
          <Heading slot="title" className={styles.title}>
            {title}
          </Heading>
          <DialogBody>{children}</DialogBody>
          <div className={styles.actions}>{actions}</div>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}

/** 본문 — 최대 높이(화면 −80)를 넘칠 때만 Tab 포커스를 받아 키보드로 스크롤한다(결정안 2.5). 아니면 Tab 첫 순서는 [취소] */
function DialogBody({ children }: { children: ReactNode }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const content = contentRef.current;
    if (!body || !content) return;
    const measure = () => setOverflowing(body.scrollHeight > body.clientHeight);
    measure();
    // 본문 칸 크기(화면 높이)와 내용 크기(글자 확대·내용 변경) 어느 쪽이 바뀌어도 다시 잰다
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <Text
      ref={bodyRef}
      slot="description"
      elementType="div"
      tabIndex={isOverflowing ? 0 : undefined}
      data-overflowing={isOverflowing || undefined}
      className={styles.body}
    >
      <div ref={contentRef}>{children}</div>
    </Text>
  );
}
