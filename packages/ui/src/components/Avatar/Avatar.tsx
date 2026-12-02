import { useState } from 'react';
import { cx } from '../../utils/cx.ts';
import styles from './Avatar.module.css';

export interface AvatarProps {
  /** 사람 이름. 사진이 없으면 첫 글자를 보인다 */
  name: string | null | undefined;
  /** 사진 주소 (불러오지 못하면 첫 글자로 바뀐다) */
  src?: string | null;
  /** sm 32(웹 목록) / md 40(모바일 목록) — design-system 7.17 */
  size?: 'sm' | 'md';
  /**
   * 옆에 이름이 글자로 이미 있으면 true(기본) — 스크린리더가 이름을 두 번 읽지 않게 숨긴다.
   * 아바타만 단독으로 있으면 false로 두어 이름을 읽게 한다.
   */
  decorative?: boolean;
  className?: string;
}

/** 이름 첫 글자 (이모지·결합 문자도 한 글자로). 비어 있으면 빈 문자열 */
export function avatarInitial(name: string | null | undefined): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) return '';
  const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });
  const first = segmenter.segment(trimmed)[Symbol.iterator]().next();
  return first.done ? '' : first.value.segment.toUpperCase();
}

/** 아바타 (7.17): 원형. 사진이 없으면 이름 첫 글자 + neutral-100 배경 */
export function Avatar({ name, src, size = 'sm', decorative = true, className }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const label = typeof name === 'string' ? name.trim() : '';
  const showImage = Boolean(src) && failedSrc !== src;
  const a11y =
    decorative || !label ? { 'aria-hidden': true as const } : { role: 'img', 'aria-label': label };

  return (
    <span data-slot="avatar" data-size={size} className={cx(styles.avatar, className)} {...a11y}>
      {showImage ? (
        <img
          src={src ?? undefined}
          alt=""
          className={styles.image}
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        avatarInitial(name)
      )}
    </span>
  );
}
