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

/** 토큰 값 꺼내기 — 실패하면 어떤 토큰이 바뀌었는지 객체 비교로 보인다 */
const values = (css: string, names: string[]) =>
  Object.fromEntries(names.map((n) => [n, css.match(new RegExp(`--${n}:\\s*([^;]+);`))?.[1]]));
const web = strip(read('styles/tokens-web.css'));
const mobile = strip(read('styles/tokens-mobile.css'));

describe('U1a 입력 칸 (designer 결정안 2026-12-10 승인)', () => {
  const field = strip(read('components/TextField/TextField.module.css'));
  const names = ['input-padding-x', 'field-message-size', 'field-message-line'];

  it('토큰: 에러 danger-600, 칸 안 여백 12 / 16, 칸 아래 문구 13·18 / 14·20', () => {
    expect(strip(read('styles/tokens.css'))).toMatch(/--color-field-error:\s*var\(--danger-600\);/);
    expect(values(web, names)).toEqual({
      'input-padding-x': 'var(--space-4)',
      'field-message-size': 'var(--text-caption-size)',
      'field-message-line': 'var(--text-caption-line)',
    });
    expect(values(mobile, names)).toEqual({
      'input-padding-x': 'var(--space-5)',
      'field-message-size': '0.875rem',
      'field-message-line': '1.25rem',
    });
  });

  it('간격: 라벨 → 칸 8, 칸 → 문구 8, 문구끼리 4', () => {
    expect(field).toMatch(/\.label\s*\{[^}]*margin-bottom: var\(--space-3\)/);
    expect(field).toMatch(/\.message\s*\{[^}]*margin: var\(--space-3\) 0 0/);
    expect(field).toMatch(/\.message \+ \.messageSlot > \.message\s*\{[^}]*var\(--space-2\)/);
  });

  it('에러는 danger 2px(1px 테두리 + 안쪽 1px), hover 규칙은 에러·읽기 전용 칸을 뺀다', () => {
    const error = field.match(/\.control\[data-invalid\]\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(error).toContain('border-color: var(--color-field-error)');
    expect(error).toContain('box-shadow: inset 0 0 0 1px var(--color-field-error)');
    const hover = field.match(
      /\.field:not\(\[data-readonly\]\)\s+\.control\[data-hovered\]:not\(([^)]*)\)\s*\{/,
    )?.[1];
    expect(hover).toContain('[data-invalid]');
    expect(hover).toContain('[data-focus-within]'); // 포커스 칸도 hover에 덮이지 않는다
  });

  it('테두리 우선순위 disabled > error > focus, 읽기 전용도 focus·error 2px (QA 설계 이슈 결정안 3.3)', () => {
    // 포커스는 brand 2px(1px 테두리 + 안쪽 1px) — 8장
    const focus = field.match(/\.control\[data-focus-within\]\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(focus).toContain('border-color: var(--color-border-focus)');
    expect(focus).toContain('box-shadow: inset 0 0 0 1px var(--color-border-focus)');
    const at = (selector: string) => field.indexOf(`${selector} {`);
    expect(at('.control[data-focus-within]')).toBeLessThan(at('.control[data-invalid]'));
    expect(at('.control[data-invalid]')).toBeLessThan(at('.control[data-disabled]'));
    expect(field).toMatch(/\.control\[data-disabled\]\s*\{[^}]*box-shadow: none/);
    // 읽기 전용은 배경만 바꾸고, 투명 테두리는 focus·error·disabled가 아닐 때만
    expect(field.match(/\.field\[data-readonly\] \.control\s*\{([^}]*)\}/)?.[1]).not.toContain(
      'border',
    );
    const transparent = field.match(
      /\.field\[data-readonly\] \.control:not\(([^)]*)\)\s*\{\s*border-color: transparent/,
    )?.[1];
    expect(transparent).toContain('[data-focus-within]');
    expect(transparent).toContain('[data-invalid]');
    expect(transparent).toContain('[data-disabled]');
  });

  it('보기 버튼 터치 영역(모바일 44)·Caps Lock 안내 색', () => {
    const password = strip(read('components/PasswordField/PasswordField.module.css'));
    const toggle = password.match(/\.toggle\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(toggle).toContain('--toggle-height: max(2rem, var(--inline-button-hit-size))');
    expect(toggle).toContain('min-width: var(--inline-button-hit-size)');
    expect(mobile).toMatch(/--inline-button-hit-size:\s*2\.75rem/);
    expect(password).toMatch(/\.capsLock\s*\{\s*color: var\(--color-status-warning-fg\)/);
  });
});

describe('U1b 확인 대화상자 (designer 결정안 2026-12-10 승인)', () => {
  const names = [
    'dialog-width',
    'dialog-radius',
    'dialog-padding',
    'dialog-body-gap',
    'dialog-actions-gap',
    'dialog-actions-columns',
  ];

  it('토큰: 웹 sm 400 / 모바일 최대 440', () => {
    expect(values(web, names)).toEqual({
      'dialog-width': '25rem',
      'dialog-radius': 'var(--radius-lg)',
      'dialog-padding': 'var(--space-6) var(--space-7) var(--space-5)',
      'dialog-body-gap': 'var(--space-5)',
      'dialog-actions-gap': 'var(--space-7)',
      'dialog-actions-columns': 'none',
    });
    expect(values(mobile, names)).toEqual({
      'dialog-width': '27.5rem',
      'dialog-radius': 'var(--radius-xl)',
      'dialog-padding': 'var(--space-7) var(--space-6) var(--space-6)',
      'dialog-body-gap': 'var(--space-3)',
      'dialog-actions-gap': 'var(--space-6)',
      'dialog-actions-columns': '1fr 2fr',
    });
  });

  it('최대 높이 화면 −80(위아래 40), 넘치면 본문만 스크롤', () => {
    const dialog = strip(read('components/Dialog/Dialog.module.css'));
    expect(dialog).toMatch(
      /\.overlay\s*\{[^}]*padding: calc\(var\(--space-9\) \+ env\(safe-area-inset-top\)\)/,
    );
    expect(dialog).toMatch(/\.body\s*\{[^}]*overflow-y: auto/);
  });
});

describe('B-1 버튼 글자 넘침 — 줄바꿈 + 화면 가장자리 px (2026-12-16 B안 승인)', () => {
  const tokens = strip(read('styles/tokens.css'));
  const button = strip(read('components/Button/Button.module.css'));
  const rule = (css: string, selector: string) =>
    css.match(
      new RegExp(`(?:^|\\n)${selector.replace(/[.[\]()'=]/g, '\\$&')}\\s*\\{([^}]*)\\}`),
    )?.[1] ?? '';

  it('버튼: 자르지 않고 어절 단위로 줄바꿈(nowrap 없음, break-word), 가운데 정렬, 버튼 줄보다 넓어지지 않음', () => {
    const base = rule(button, '.button');
    expect(base).not.toContain('white-space');
    expect(base).toContain('overflow-wrap: break-word');
    expect(base).toContain('text-align: center');
    expect(base).toContain('max-width: 100%');
    expect(rule(button, '.label')).toContain('min-width: 0');
  });

  it('버튼 위아래 여백 = (한 줄 높이 − 글자 줄 높이) ÷ 2 − 테두리 → 한 줄이면 크기 표 높이 그대로 (7.1)', () => {
    expect(rule(button, '.button')).toContain(
      'padding: var(--button-padding-y-md) var(--button-padding-x-md)',
    );
    expect(rule(button, ".button[data-size='sm']")).toContain(
      'padding: var(--button-padding-y-sm) var(--button-padding-x-sm)',
    );
    expect(rule(button, ".button[data-size='lg']")).toContain(
      'padding: var(--button-padding-y-lg) var(--button-padding-x-lg)',
    );
    for (const size of ['sm', 'md', 'lg']) {
      expect(tokens).toContain(
        `--button-padding-y-${size}: calc((var(--button-height-${size}) - var(--text-label-line)) / 2 - 1px);`,
      );
    }
    // 7.1 크기 표: 웹 32·40·48 / 모바일 48·52, 글자 줄 높이 웹 20 / 모바일 22
    const names = ['button-height-sm', 'button-height-md', 'button-height-lg', 'text-label-line'];
    expect(values(web, names)).toEqual({
      'button-height-sm': '2rem',
      'button-height-md': '2.5rem',
      'button-height-lg': '3rem',
      'text-label-line': '1.25rem',
    });
    expect(values(mobile, names)).toEqual({
      'button-height-sm': '3rem',
      'button-height-md': '3rem',
      'button-height-lg': '3.25rem',
      'text-label-line': '1.375rem',
    });
  });

  it('loading 겹친 칸: 격자 minmax(0, auto) — 넓은 쪽 폭·높은 쪽 높이를 차지하되 버튼 안쪽 폭을 넘지 않음', () => {
    const layers = rule(button, '.layers');
    expect(layers).toContain('display: grid');
    expect(layers).toContain('grid-template-columns: minmax(0, auto)');
    expect(layers).toContain('min-width: 0');
    expect(layers).toContain('max-width: 100%');
    expect(rule(button, '.layer')).toContain('grid-area: 1 / 1');
    expect(rule(button, '.layer')).toContain('min-width: 0');
  });

  it('화면 가장자리 좌우 여백 토큰은 px (design-system 5.1) — 글자를 키워도 그대로', () => {
    expect(values(tokens, ['gutter-5', 'gutter-6', 'gutter-7', 'gutter-8'])).toEqual({
      'gutter-5': '16px',
      'gutter-6': '20px',
      'gutter-7': '24px',
      'gutter-8': '32px',
    });
  });

  it('상태 블록 안쪽 좌우 24 px·위아래 40 rem, 버튼 줄은 버튼째 줄넘김', () => {
    const state = strip(read('components/StateScreen/StateScreen.module.css'));
    expect(rule(state, '.root')).toContain('padding: var(--space-9) var(--gutter-7)');
    expect(rule(state, ".root[data-size='compact']")).toContain(
      'padding: var(--space-9) var(--gutter-7)',
    );
    expect(rule(state, '.actions')).toContain('flex-wrap: wrap');
  });

  it('바텀시트 안쪽 20·확인 대화상자·토스트와 화면 사이 20은 px', () => {
    const sheet = strip(read('components/Sheet/Sheet.module.css'));
    expect(rule(sheet, '.header')).toContain(
      'padding: var(--space-2) var(--space-3) var(--space-3) var(--gutter-6)',
    );
    expect(rule(sheet, '.footer')).toMatch(/padding: var\(--space-4\) var\(--gutter-6\) /);
    const dialog = strip(read('components/Dialog/Dialog.module.css'));
    expect(rule(dialog, '.overlay')).toMatch(/env\(safe-area-inset-top\)\) var\(--gutter-6\)/);
    const toast = strip(read('components/Toast/Toast.module.css'));
    expect(rule(toast, '.region')).toContain('max-width: calc(100vw - var(--gutter-6) * 2)');
  });
});
