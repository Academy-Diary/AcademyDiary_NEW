import { useLiveText } from '../../hooks/useLiveText.ts';
import { cx } from '../../utils/cx.ts';
import styles from './Spinner.module.css';

export type SpinnerSize = 16 | 24 | 32;

export interface SpinnerProps {
  /** 16(버튼) / 24(목록) / 32(페이지) — design-system 7.14 */
  size?: SpinnerSize;
  /** 스크린리더에 전할 문구 (기본 "불러오는 중") */
  label?: string;
  /**
   * 옆에 진행 문구가 이미 있을 때(버튼 안 "저장 중" 등) 스피너는 장식으로만 둔다.
   * 이때는 글자색을 따르고 스크린리더에 읽히지 않는다.
   */
  decorative?: boolean;
  className?: string;
}

/** 원형 스피너 (design-system 7.14). 장식이 아니면 role="status"로 "불러오는 중"을 전한다. */
export function Spinner({
  size = 24,
  label = '불러오는 중',
  decorative = false,
  className,
}: SpinnerProps) {
  // 라이브 영역은 빈 채로 먼저 두고 글자는 뒤에 채운다 (스크린리더가 변화로 읽도록)
  const liveLabel = useLiveText(label, !decorative);
  const circle = (
    <span
      className={cx(styles.circle, decorative && styles.current)}
      data-size={size}
      aria-hidden="true"
    />
  );
  if (decorative) {
    return (
      <span data-slot="spinner" className={cx(styles.root, className)}>
        {circle}
      </span>
    );
  }
  return (
    <span data-slot="spinner" role="status" className={cx(styles.root, className)}>
      {circle}
      <span className={styles.srOnly}>{liveLabel}</span>
    </span>
  );
}
