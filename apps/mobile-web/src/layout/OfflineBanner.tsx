/**
 * L-S7 네트워크 끊김 배너 (00-layout 4장): 화면 최상단 고정 warning.
 * 연결이 돌아오면 success "다시 연결됐어요"를 2초 보이고 사라진다.
 * 라이브 영역(role="status")은 늘 두고 안의 배너만 바꾼다 — 새로 마운트한 영역은 스크린리더가 놓칠 수 있음(웹 QA B-14).
 */
import { RECONNECTED_BANNER_MS, useOnlineStatus } from '@academy/app-core';
import { Banner } from '@academy/ui';
import { CircleCheck, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';

import styles from './OfflineBanner.module.css';

export function OfflineBanner() {
  const online = useOnlineStatus();
  // 끊긴 적이 있는 상태에서 다시 연결됐는지 — 렌더 중에 상태를 맞춘다(effect 안 setState 회피)
  const [wasOffline, setWasOffline] = useState(false);
  const [showReconnected, setShowReconnected] = useState(false);
  if (!online && !wasOffline) {
    setWasOffline(true);
    // 복귀 배너가 떠 있는 2초 안에 다시 끊기면 그 타이머를 끝낸다(effect 정리) → 다음 연결 때 2초를 새로 센다
    setShowReconnected(false);
  }
  if (online && wasOffline) {
    setWasOffline(false);
    setShowReconnected(true);
  }

  useEffect(() => {
    if (!showReconnected) return;
    const timer = window.setTimeout(() => setShowReconnected(false), RECONNECTED_BANNER_MS);
    return () => window.clearTimeout(timer);
  }, [showReconnected]);

  return (
    <div className={styles.fixed} role="status">
      {!online ? (
        <Banner tone="warning" icon={<WifiOff />} live="off">
          인터넷 연결이 끊겼어요. 연결되면 자동으로 다시 불러올게요.
        </Banner>
      ) : showReconnected ? (
        <Banner tone="success" icon={<CircleCheck />} live="off">
          다시 연결됐어요
        </Banner>
      ) : null}
    </div>
  );
}
