/**
 * 브레이크포인트 (design-system 5.6). CSS 변수는 미디어쿼리에 쓸 수 없어 TS 상수로 둔다.
 * CSS에서는 같은 값을 숫자로 쓰고 `bp-md` 같은 이름을 주석으로 남긴다.
 * 값은 각 구간의 시작 폭(px)이다.
 */
export const breakpoints = {
  /** 360~767: 웹은 깨지지 않는 정도만, 모바일 웹 기준 390 */
  sm: 360,
  /** 768~1023: 웹 사이드 내비 → 아이콘 레일 72 */
  md: 768,
  /** 1024~1279: 웹 사이드 내비 펼침 240 */
  lg: 1024,
  /** 1280~: 웹 기준 폭, 콘텐츠 최대 1200 */
  xl: 1280,
} as const;

/** 모바일 웹: 481px 이상은 가운데 480px 고정 폭 (5.6) */
export const MOBILE_MAX_CONTENT_WIDTH = 480;

export type Breakpoint = keyof typeof breakpoints;

/** `matchMedia`에 넣을 최소 폭 쿼리 */
export function minWidthQuery(bp: Breakpoint): string {
  return `(min-width: ${breakpoints[bp]}px)`;
}
