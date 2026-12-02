import { afterEach, describe, expect, it } from 'vitest';
import { loadFontStylesheet } from './fonts.ts';

describe('loadFontStylesheet', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('<link rel="stylesheet">를 head에 넣고, 같은 주소는 한 번만 넣는다', () => {
    const first = loadFontStylesheet('/assets/fonts.css');
    const second = loadFontStylesheet('/assets/fonts.css');
    expect(second).toBe(first);
    const links = document.head.querySelectorAll('link[rel="stylesheet"]');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/assets/fonts.css');
  });
});
