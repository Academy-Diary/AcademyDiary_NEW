import type { ReactNode } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { cx } from '../../utils/cx.ts';
import { Spinner } from '../Spinner/Spinner.tsx';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger' | 'danger-outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<
  AriaButtonProps,
  'children' | 'className' | 'style' | 'isPending' | 'render'
> {
  /** design-system 7.1 변형. 화면의 주 동작(primary)은 1개 */
  variant?: ButtonVariant;
  /** sm 32 / md 40 / lg 48 (웹), md 48 / lg 52 (모바일 — sm은 모바일에서 쓰지 않음) */
  size?: ButtonSize;
  /**
   * 진행 중: 버튼 크기를 유지한 채 스피너 + 진행 문구로 바꾸고 중복 누름을 막는다(7.1·7.14).
   * 포커스는 유지된다.
   */
  isLoading?: boolean;
  /**
   * 진행 중 문구 ("{동작} 중" — 예: "저장 중"). 없으면 원래 글자를 그대로 둔다.
   * loading을 쓸 버튼은 처음부터 이 값을 주면 두 상태 중 넓은 쪽 폭으로 고정된다(7.1).
   */
  loadingText?: string;
  /** 글자 왼쪽 아이콘 (20px, 간격 8) */
  icon?: ReactNode;
  /** 모바일 주 버튼처럼 폭 100% */
  fullWidth?: boolean;
  className?: string;
  children: ReactNode;
}

/** 버튼 (design-system 7.1). React Aria Button 기반 — 키보드·터치·포커스 처리 포함 */
export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  loadingText,
  icon,
  fullWidth = false,
  className,
  children,
  ...rest
}: ButtonProps) {
  // loading을 쓰는 버튼(진행 문구를 주었거나 지금 진행 중)만 두 내용을 겹쳐 그린다
  const canLoad = loadingText !== undefined || isLoading;
  const idle = (
    <>
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span className={styles.label}>{children}</span>
    </>
  );
  return (
    <AriaButton
      {...rest}
      isPending={isLoading}
      // RAC Button은 aria-busy를 DOM에 전달하지 않아 render로 직접 붙인다 (진행 중 알림 — 7.14)
      render={(domProps, { isPending }) => (
        <button {...domProps} aria-busy={isPending || undefined} />
      )}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-full-width={fullWidth || undefined}
      className={cx(styles.button, className)}
    >
      {canLoad ? (
        // 두 내용을 같은 격자 칸에 겹쳐 넓은 쪽 폭·줄이 많은 쪽 높이를 처음부터 차지한다
        // → loading으로 바뀌어도 폭·높이·옆 버튼 위치 유지(7.1). 쓰지 않는 쪽은 visibility: hidden + aria-hidden (접근성 이름은 보이는 쪽 글자)
        <span className={styles.layers}>
          <span
            className={styles.layer}
            data-slot="button-layer"
            data-active={!isLoading || undefined}
            aria-hidden={isLoading || undefined}
          >
            {idle}
          </span>
          <span
            className={styles.layer}
            data-slot="button-layer"
            data-active={isLoading || undefined}
            aria-hidden={!isLoading || undefined}
          >
            <Spinner size={16} decorative />
            <span className={styles.label}>{loadingText ?? children}</span>
          </span>
        </span>
      ) : (
        idle
      )}
    </AriaButton>
  );
}
