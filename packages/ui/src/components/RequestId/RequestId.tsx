import { useEffect, useRef, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Check, Copy } from 'lucide-react';
import { cx } from '../../utils/cx.ts';
import styles from './RequestId.module.css';

/** 복사 성공 표시 시간 (7.15.1 — 2초 동안 "복사됨") */
export const REQUEST_ID_COPIED_MS = 2000;
/** 화면에 보이는 요청 ID 자릿수 (앞 8자리) */
export const REQUEST_ID_VISIBLE_LENGTH = 8;

export interface RequestIdProps {
  /** 전체 요청 ID (UUID). 복사는 전체, 화면에는 앞 8자리 */
  requestId: string;
  /**
   * screen: L-S3a 에러 화면 — 가운데 한 줄, 글자색 secondary
   * banner: 동작 실패 배너 안 — 왼쪽 정렬, 배너 글자색
   */
  placement?: 'screen' | 'banner';
  className?: string;
}

type CopyState = 'idle' | 'copied' | 'failed';

async function writeClipboard(text: string): Promise<void> {
  const clipboard = (globalThis.navigator as Navigator | undefined)?.clipboard;
  if (!clipboard || typeof clipboard.writeText !== 'function')
    throw new Error('clipboard unavailable');
  await clipboard.writeText(text);
}

/**
 * 요청 ID 표시 + [복사] (design-system 7.15.1). 5xx L-S3a·동작 실패 배너에만 쓴다(조건 판단은 호출하는 쪽).
 * 복사 실패(클립보드 권한 없음·http 개발 주소·셸 웹뷰)면 전체 ID를 선택 가능한 글자로 보여준다.
 */
export function RequestId({ requestId, placement = 'screen', className }: RequestIdProps) {
  // 상태는 어느 요청 ID에 대한 것인지 함께 기억한다 → 요청 ID가 바뀌면(다시 시도 후 또 실패) 자연히 처음 상태
  const [copyState, setCopyState] = useState<{ id: string; state: CopyState; announce: string }>({
    id: requestId,
    state: 'idle',
    announce: '',
  });
  const current = copyState.id === requestId ? copyState : { state: 'idle' as const, announce: '' };
  const state = current.state;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    const id = requestId;
    try {
      await writeClipboard(id);
      setCopyState({ id, state: 'copied', announce: '' });
      // 라이브 영역에 같은 문구를 다시 넣어도 읽히도록 한 박자 뒤에 채운다
      timer.current = setTimeout(() => {
        setCopyState({ id, state: 'copied', announce: '요청 ID를 복사했어요' });
        timer.current = setTimeout(
          () => setCopyState({ id, state: 'idle', announce: '' }),
          REQUEST_ID_COPIED_MS,
        );
      }, 50);
    } catch {
      setCopyState({ id, state: 'failed', announce: '' });
    }
  }

  return (
    <div data-slot="request-id" data-placement={placement} className={cx(styles.root, className)}>
      <div className={styles.line}>
        <span className={styles.text}>
          요청 ID{' '}
          <span className={styles.value}>{requestId.slice(0, REQUEST_ID_VISIBLE_LENGTH)}</span>
        </span>
        <AriaButton aria-label="요청 ID 복사" className={styles.copy} onPress={copy}>
          {state === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span aria-hidden="true">{state === 'copied' ? '복사됨' : '복사'}</span>
        </AriaButton>
      </div>
      {/* 실패 안내 영역은 늘 두고 내용만 채운다 (새로 마운트한 alert는 놓칠 수 있음 — QA B-14) */}
      <div role="alert">
        {state === 'failed' ? (
          <p className={styles.failed}>
            복사하지 못했어요. 아래 요청 ID를 직접 복사해 주세요.
            <span className={styles.full}>{requestId}</span>
          </p>
        ) : null}
      </div>
      <span role="status" className="u-visually-hidden">
        {current.announce}
      </span>
    </div>
  );
}
