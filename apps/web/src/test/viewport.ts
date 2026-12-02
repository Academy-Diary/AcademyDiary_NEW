/**
 * 테스트용 화면 폭 — jsdom에는 레이아웃이 없어 matchMedia를 폭 값으로 흉내 낸다.
 * `(min-width: Npx)`와 `(prefers-reduced-motion: …)`만 다룬다.
 */
const DEFAULT_WIDTH = 1280;
let width = DEFAULT_WIDTH;
const listeners = new Set<() => void>();

function matches(query: string): boolean {
  const min = /min-width:\s*(\d+)px/.exec(query);
  if (min) return width >= Number(min[1]);
  const max = /max-width:\s*(\d+)px/.exec(query);
  if (max) return width <= Number(max[1]);
  return false;
}

window.matchMedia = (query: string) =>
  ({
    get matches() {
      return matches(query);
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    addListener: (listener: () => void) => listeners.add(listener),
    removeListener: (listener: () => void) => listeners.delete(listener),
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList;

export function setViewportWidth(next: number): void {
  width = next;
  for (const listener of listeners) listener();
}

export function resetViewport(): void {
  width = DEFAULT_WIDTH;
}
