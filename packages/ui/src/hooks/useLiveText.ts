import { useEffect, useState } from 'react';

/**
 * 라이브 영역(role="status")에 넣을 글자를 한 박자 늦게 채운다.
 * 스크린리더는 이미 글자가 든 채로 새로 생긴 라이브 영역을 읽지 않을 수 있다 →
 * 영역을 빈 채로 먼저 그리고, 그 뒤 글자를 넣어 "바뀐 내용"으로 읽히게 한다(QA B-3).
 */
export const LIVE_TEXT_DELAY_MS = 100;

export function useLiveText(text: string, enabled = true): string {
  const [live, setLive] = useState('');
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => setLive(text), LIVE_TEXT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, enabled]);
  return enabled ? live : '';
}
