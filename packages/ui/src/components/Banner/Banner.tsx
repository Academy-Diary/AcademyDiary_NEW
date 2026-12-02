import type { ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { X } from 'lucide-react';
import { cx } from '../../utils/cx.ts';
import styles from './Banner.module.css';

export type BannerTone = 'info' | 'success' | 'warning' | 'danger';

interface BannerBaseProps {
  /** 왼쪽 아이콘 (의미색 500). 아이콘 이름은 각 화면 명세 (design-system 7.18) */
  icon?: ReactNode;
  /** 배너 문구 */
  children: ReactNode;
  /** 문구 아래 줄 (동작 실패 배너의 요청 ID 등 — 7.15.1, 간격 4) */
  details?: ReactNode;
  /** 오른쪽 동작 링크·버튼 (예: "납부하기") */
  action?: ReactNode;
  /**
   * 스크린리더 알림 방식. 기본: danger = alert(8장 "에러 배너 role=alert"), 그 외 = 없음.
   * 네트워크 끊김처럼 나중에 나타나는 배너는 'status'를 지정한다.
   */
  live?: 'alert' | 'status' | 'off';
  className?: string;
}

/** 닫기 버튼은 정보성(info) 배너에만 (7.11 — 조치가 필요한 배너는 닫을 수 없다) */
export type BannerProps = BannerBaseProps &
  (
    | { tone: 'info'; onDismiss?: () => void; dismissLabel?: string }
    | { tone: Exclude<BannerTone, 'info'>; onDismiss?: never; dismissLabel?: never }
  );

/** 배너(인라인 알림) — design-system 7.11 */
export function Banner({
  tone,
  icon,
  children,
  details,
  action,
  live,
  onDismiss,
  dismissLabel = '닫기',
  className,
}: BannerProps) {
  const liveMode = live ?? (tone === 'danger' ? 'alert' : 'off');
  return (
    <div
      data-slot="banner"
      data-tone={tone}
      role={liveMode === 'off' ? undefined : liveMode}
      className={cx(styles.banner, className)}
    >
      {icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <div className={styles.body}>
        <div className={styles.message}>{children}</div>
        {details ? <div className={styles.details}>{details}</div> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
      {tone === 'info' && onDismiss ? (
        <AriaButton aria-label={dismissLabel} className={styles.dismiss} onPress={onDismiss}>
          <X aria-hidden="true" />
        </AriaButton>
      ) : null}
    </div>
  );
}
