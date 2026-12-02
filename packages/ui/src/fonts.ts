/**
 * 글꼴 CSS를 렌더를 막지 않게 불러온다 (design-system 4.1).
 * 스크립트로 넣은 <link rel="stylesheet">는 첫 렌더를 막지 않는다. 글꼴은 font-display: swap이라
 * 오기 전에는 시스템 글꼴로 보인다. 같은 주소를 두 번 넣지 않는다.
 *
 * @param href 앱 번들러가 준 글꼴 CSS 주소 (`@academy/ui/fonts.css?url`)
 */
export function loadFontStylesheet(href: string, doc: Document = document): HTMLLinkElement {
  const existing = Array.from(
    doc.querySelectorAll<HTMLLinkElement>('link[data-academy-fonts]'),
  ).find((link) => link.getAttribute('href') === href);
  if (existing) return existing;
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.academyFonts = '';
  doc.head.append(link);
  return link;
}
