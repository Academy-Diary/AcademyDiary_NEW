// CSS 규칙 고정 검사: jsdom은 CSS Modules·토큰을 계산하지 않으므로 원문으로 확인한다
// (실제 계산 값 비교는 B 단계 Playwright computed style)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(join(import.meta.dirname, '..', rel), 'utf8');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('디자인 규칙 (design-system 3.3·7.12·8장)', () => {
  const tokens = strip(read('styles/tokens.css'));

  it('토스트 동작 버튼 pressed 배경은 흰색 18% (brand-200 글자 대비 4.5:1)', () => {
    expect(tokens).toMatch(/--color-on-inverse-pressed:\s*rgba\(255,\s*255,\s*255,\s*0\.18\)/);
  });

  it('danger 토스트 동작 버튼은 흰 글자 + 밑줄', () => {
    expect(tokens).toMatch(/--color-toast-danger-action-fg:\s*var\(--neutral-0\)/);
    const toast = strip(read('components/Toast/Toast.module.css'));
    const rule = toast.match(/\.toast\[data-tone='danger'\] \.action\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toContain('color: var(--color-toast-danger-action-fg)');
    expect(rule).toContain('text-decoration: underline');
  });

  it('두 번 탭 확대만 막고 두 손가락 확대는 남긴다 (touch-action: manipulation)', () => {
    const base = strip(read('styles/base.css'));
    const html = base.match(/(?:^|\n)html\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(html).toContain('touch-action: manipulation');
  });
});
