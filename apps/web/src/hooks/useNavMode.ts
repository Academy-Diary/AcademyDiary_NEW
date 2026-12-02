import { minWidthQuery } from '@academy/ui';

import { useUiStore } from '../stores/ui-store.ts';
import { useMediaQuery } from './useMediaQuery.ts';

/** 폭별 사이드 내비 형태 (00-layout 2.4) — 1024~1279에서만 사용자가 접을 수 있다 */
export type NavMode = 'full' | 'rail' | 'none';

export function useNavMode(): { mode: NavMode; canCollapse: boolean } {
  const isXl = useMediaQuery(minWidthQuery('xl'));
  const isLg = useMediaQuery(minWidthQuery('lg'));
  const isMd = useMediaQuery(minWidthQuery('md'));
  const collapsed = useUiStore((s) => s.navCollapsed);
  if (isXl) return { mode: 'full', canCollapse: false };
  if (isLg) return { mode: collapsed ? 'rail' : 'full', canCollapse: true };
  if (isMd) return { mode: 'rail', canCollapse: false };
  return { mode: 'none', canCollapse: false };
}
