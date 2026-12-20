/**
 * 글자 크기를 키워도 버튼 글자가 버튼 밖으로 넘치지 않는다 (tester C1-4 B-1, design-system 7.1 "글자가 버튼보다 길 때"·5.1·8장).
 * - 루트 글자 100·150·200%(tester 재현 방법 `document.documentElement.style.fontSize`), 폭 320·390, 그리고 폭 195·글자 100%(페이지 확대 200%와 같은 CSS 폭)
 * - 버튼 글자(숨은 진행 문구 겹 포함)가 버튼 **내용 상자**(테두리·좌우 안쪽 여백을 뺀 폭) 안에 있고, 어절 안에서 쪼개지지 않는다
 * - 버튼 높이 = 한 줄일 때 크기 표 값(모바일 md 48) + 늘어난 줄 수 × 글자 줄 높이
 * - 화면 가장자리 좌우 여백은 px — 전체 화면 상태 40(틀 16 + 상태 블록 24), 탭 콘텐츠 16(C2에서 20)
 */
import { expect, test, type Page } from '@playwright/test';

/** 글꼴을 다 받고 한 번 그린 뒤에 잰다 (측정 흔들림 방지) */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/** 루트 글자 크기 바꾸기 (브라우저·OS 글자 크기 설정 흉내) */
async function setTextZoom(page: Page, percent: number) {
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = `${size}%`;
  }, percent);
  await settle(page);
}

async function open(page: Page, url: string, title: string, width: number, zoom: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await settle(page);
  await setTextZoom(page, zoom);
}

/** 버튼마다 글자(숨은 진행 문구 겹 포함)를 어절 단위로 재어 버튼 안에 있는지 본다 */
async function measureButtons(page: Page, selector = 'main button') {
  return page.evaluate(
    (sel) =>
      [...document.querySelectorAll<HTMLElement>(sel)].map((button) => {
        const px = (value: string) => parseFloat(value) || 0;
        const box = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        const content = {
          left: box.left + px(style.borderLeftWidth) + px(style.paddingLeft),
          right: box.right - px(style.borderRightWidth) - px(style.paddingRight),
          top: box.top + px(style.borderTopWidth),
          bottom: box.bottom - px(style.borderBottomWidth),
        };
        /** 줄 수 = 서로 다른 top 개수 (2px 안쪽 차이는 같은 줄) */
        const distinct = (tops: number[]) =>
          [...tops]
            .sort((a, b) => a - b)
            .filter((top, i, all) => i === 0 || top - (all[i - 1] ?? top) > 2).length;
        let words = 0;
        let overflow = -Infinity;
        const splitWords: string[] = [];
        const holders = new Set<HTMLElement>();
        const groups = new Map<Element, number[]>();
        /** 글자 칸마다 줄(top)별 글자 좌우 끝 */
        const rows = new Map<HTMLElement, { top: number; left: number; right: number }[]>();
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const holder = node.parentElement;
          if (!holder) continue;
          const group = holder.closest('[data-slot="button-layer"]') ?? button;
          const tops = groups.get(group) ?? [];
          for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            const rects = [...range.getClientRects()].filter((r) => r.width > 0);
            if (rects.length === 0) continue;
            words += 1;
            holders.add(holder);
            groups.set(group, tops);
            for (const r of rects) {
              overflow = Math.max(
                overflow,
                content.left - r.left,
                r.right - content.right,
                content.top - r.top,
                r.bottom - content.bottom,
              );
              tops.push(r.top);
              const list = rows.get(holder) ?? [];
              rows.set(holder, list);
              const row = list.find((item) => Math.abs(item.top - r.top) <= 2);
              if (row) {
                row.left = Math.min(row.left, r.left);
                row.right = Math.max(row.right, r.right);
              } else list.push({ top: r.top, left: r.left, right: r.right });
            }
            if (distinct(rects.map((r) => r.top)) > 1) splitWords.push(word[0]);
          }
        }
        let offCenter = 0;
        for (const [holder, list] of rows) {
          const h = holder.getBoundingClientRect();
          for (const row of list)
            offCenter = Math.max(
              offCenter,
              Math.abs((row.left + row.right - h.left - h.right) / 2),
            );
        }
        return {
          label: (button.getAttribute('aria-label') ?? button.textContent ?? '').trim(),
          isButton: button.getAttribute('data-slot') === 'button', // packages/ui Button — 아니면 요청 ID [복사] 같은 인라인 글자 버튼
          // 상태 화면 버튼 줄에 바로 든 버튼
          inActions: button.parentElement?.getAttribute('data-slot') === 'state-screen-actions',
          words, // 잰 어절 수 — 0이면 아무것도 재지 못한 것(빈 글자로 통과하지 않게)
          overflow, // 글자가 내용 상자(좌우: 테두리·안쪽 여백 안 / 위아래: 테두리 안)를 넘은 최대 거리(px)
          // 글자를 직접 담은 칸(label 등)이 줄을 바꾸지 않고 넘친 폭
          labelOverflow: Math.max(0, ...[...holders].map((h) => h.scrollWidth - h.clientWidth)),
          splitWords, // 줄이 바뀌며 둘로 나뉜 어절 (조각들의 top 좌표가 다름)
          lines: Math.max(0, ...[...groups.values()].map(distinct)), // 글자 줄 수 (겹이 있으면 많은 쪽)
          offCenter, // 줄 가운데가 글자 칸 가운데에서 벗어난 최대 거리(px) — 여러 줄은 가운데 정렬(7.1)
          left: box.left,
          right: box.right,
          width: box.width,
          height: box.height,
          minHeight: px(style.minHeight),
          lineHeight: px(style.lineHeight),
        };
      }),
    selector,
  );
}

type ButtonMeasure = Awaited<ReturnType<typeof measureButtons>>[number];

/** 글자가 버튼 안, 어절 안 쪼개짐 없음, 높이 = 한 줄 높이 + 늘어난 줄 × 줄 높이 (7.1) */
function expectButtonFits(button: ButtonMeasure) {
  expect(button.words, `${button.label} 잰 글자`).toBeGreaterThan(0);
  // 0.5: 소수 좌표 반올림 여유. 줄을 바꾸지 않고 넘치면 수 px 이상 넘는다
  expect(button.overflow, `${button.label} 글자가 내용 상자 밖으로`).toBeLessThanOrEqual(0.5);
  expect(button.labelOverflow, `${button.label} 글자 칸 가로 넘침`).toBeLessThanOrEqual(0);
  expect(button.splitWords, `${button.label} 어절 쪼개짐`).toEqual([]);
  expect(button.offCenter, `${button.label} 줄 가운데 정렬`).toBeLessThanOrEqual(1);
  if (!button.isButton) return; // 요청 ID [복사](7.15.1)는 7.1 크기 체계 밖 — 높이 고정 28
  expect(button.height, `${button.label} 높이(${button.lines}줄)`).toBeCloseTo(
    button.minHeight + (button.lines - 1) * button.lineHeight,
    0,
  );
}

/** 두 버튼의 크기와 서로의 위치 (누르면 화면이 스크롤되므로 페이지 좌표 대신 두 버튼 사이 거리로 비교) */
async function pairGeometry(page: Page, first: string, second: string) {
  const [a, b] = await Promise.all([
    page.getByRole('button', { name: first }).boundingBox(),
    page.getByRole('button', { name: second }).boundingBox(),
  ]);
  if (!a || !b) throw new Error('버튼을 찾지 못했어요');
  return {
    first: { x: a.x, width: a.width, height: a.height },
    second: { x: b.x, width: b.width, height: b.height },
    gap: b.y - a.y,
  };
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const fullStates = [
  { screen: 'L-S5c', url: '/?mock=student-consent', title: '보호자 동의를 기다리고 있어요' },
  { screen: 'L-S6c', url: '/?mock=parent-suspended-multi', title: '이용이 정지된 학원이에요' },
  { screen: 'L-S9', url: '/?mock=no-academy', title: '이용할 수 있는 학원이 없어요' },
  {
    screen: 'L-S3a',
    url: '/grades?mock=refresh-error',
    title: '일시적인 문제로 화면을 불러오지 못했어요',
  },
] as const;

const conditions = [
  { width: 320, zoom: 100 },
  { width: 320, zoom: 150 },
  { width: 320, zoom: 200 },
  { width: 390, zoom: 150 },
  { width: 390, zoom: 200 },
  { width: 195, zoom: 100 },
] as const;

for (const state of fullStates) {
  for (const { width, zoom } of conditions) {
    test(`${state.screen} 폭 ${width}·글자 ${zoom}%: 버튼 글자가 버튼 안, 어절 안 쪼개짐 없음, 좌우 여백 40`, async ({
      page,
    }) => {
      await open(page, state.url, state.title, width, zoom);

      const buttons = await measureButtons(page);
      expect(buttons.filter((b) => b.inActions).length).toBeGreaterThan(0);
      for (const button of buttons) {
        expectButtonFits(button);
        if (!button.inActions) continue;
        // 폭 100% 버튼, 화면 가장자리에서 40 — 글자를 키워도 그대로(px, 00-layout 4장 머리)
        expect(button.left, `${button.label} 왼쪽 여백`).toBe(40);
        expect(button.right, `${button.label} 오른쪽 여백`).toBe(width - 40);
        if (zoom === 100 && width === 320) {
          // 글자 100%·폭 320에서는 한 줄(design-system 9.2), 한 줄 높이는 크기 표 그대로 모바일 md 48(7.1)
          expect(button.lines, `${button.label} 줄 수`).toBe(1);
          expect(button.height, `${button.label} 한 줄 높이`).toBe(48);
        }
      }
      await noHorizontalOverflow(page);
    });
  }
}

/*
 * [새로고침] 진행 상태 — 세션 조회가 2초 걸리는 목 시나리오로 실제로 누른다.
 * 설계 조건(320·390 × 150·200%, 195·100%)에서는 두 겹(새로고침 / 스피너 + 확인 중)이 모두 한 줄이라,
 * 진행 겹만 줄을 바꾸는 경우를 보려고 폭 260·글자 200%(내용 상자 114 < 진행 겹 139 > 기본 겹 111)도 잰다 — 조건 밖, 크기 유지 장치 확인용
 */
for (const { width, zoom, loadingLines } of [
  { width: 320, zoom: 200, loadingLines: 1 },
  { width: 195, zoom: 100, loadingLines: 1 },
  { width: 260, zoom: 200, loadingLines: 2 },
] as const) {
  test(`[새로고침]을 눌러 "확인 중"이 되어도 버튼 크기·옆 버튼 위치가 같다 — 폭 ${width}·글자 ${zoom}% (7.1 loading)`, async ({
    page,
  }) => {
    await open(page, '/?mock=student-consent-slow', '보호자 동의를 기다리고 있어요', width, zoom);
    const refresh = page.getByRole('button', { name: '새로고침' });
    const before = await pairGeometry(page, '새로고침', '로그아웃');
    // 누르기 전에도 숨은 진행 겹까지 재서 높이 = 줄이 많은 겹
    const [idle] = await measureButtons(page, '[data-slot="state-screen-actions"] > button');
    expect(idle).toBeDefined();
    expect(idle!.lines).toBe(loadingLines);
    expectButtonFits(idle!);

    await refresh.click();
    const busy = page.getByRole('button', { name: '확인 중' });
    await expect(busy).toHaveAttribute('aria-busy', 'true');
    await settle(page);
    expect(await pairGeometry(page, '확인 중', '로그아웃')).toEqual(before);
    const [measured] = await measureButtons(page, '[aria-busy="true"]');
    expect(measured).toBeDefined();
    expectButtonFits(measured!);

    // 진행 상태가 끝나면 원래 글자로 돌아오고 크기도 그대로
    await expect(refresh).toBeVisible({ timeout: 5_000 });
    await settle(page);
    expect(await pairGeometry(page, '새로고침', '로그아웃')).toEqual(before);
  });
}

for (const { width, zoom } of [
  { width: 320, zoom: 200 },
  { width: 195, zoom: 100 },
] as const) {
  test(`L-S3a 요청 ID [복사] → "복사됨"이 되어도 글자가 버튼 안 — 폭 ${width}·글자 ${zoom}% (7.15.1)`, async ({
    page,
  }) => {
    // 개발 주소(http)·자동화 브라우저에는 클립보드 권한이 없어 복사 성공 상태를 흉내 낸다
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.resolve() },
      });
    });
    await open(
      page,
      '/grades?mock=refresh-error',
      '일시적인 문제로 화면을 불러오지 못했어요',
      width,
      zoom,
    );
    const copy = page.getByRole('button', { name: '요청 ID 복사' });
    const [idle] = await measureButtons(page, '[data-slot="request-id"] button');
    await copy.click();
    await expect(copy).toHaveText('복사됨');
    await settle(page);
    const [copied] = await measureButtons(page, '[data-slot="request-id"] button');
    expect(copied).toBeDefined();
    expectButtonFits(copied!);
    // 글자가 늘어난 만큼 버튼이 넓어진다(줄이지 않음) — 화면 밖으로는 나가지 않는다
    expect(copied!.width).toBeGreaterThan(idle!.width);
    expect(copied!.right).toBeLessThanOrEqual(width - 40);
    await noHorizontalOverflow(page);
  });
}

test('탭 콘텐츠 좌우 여백은 글자를 키워도 px 그대로 (design-system 5.1)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/attendance?mock=student-ready');
  await expect(page.getByText('출석 화면은 Phase 3-1에서 만들 예정이에요.')).toBeVisible();
  await settle(page);
  await setTextZoom(page, 200);
  const padding = await page.evaluate(() => {
    const main = getComputedStyle(document.getElementById('main-content') as HTMLElement);
    return [main.paddingLeft, main.paddingRight];
  });
  // 지금 구현 16 — 문서 값 20(320~359는 16)으로 바꾸는 것은 C2 (PM 지시 2026-12-15)
  expect(padding).toEqual(['16px', '16px']);
  await noHorizontalOverflow(page);
});

test('폭 320·글자 200%: 오프라인 배너 좌우 16 (L-S7)', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/attendance?mock=student-ready');
  await expect(page.getByText('출석 화면은 Phase 3-1에서 만들 예정이에요.')).toBeVisible();
  await setTextZoom(page, 200);
  await context.setOffline(true);
  const banner = page.locator('[role="status"] > [data-slot="banner"]');
  await expect(banner).toContainText('인터넷 연결이 끊겼어요');
  // 화면 폭 전체 배너 → 안쪽 좌우 16이 곧 화면 가장자리 여백(design-system 5.1). 공용 Banner(rem)보다 앱 규칙이 이긴다
  await expect(banner).toHaveCSS('padding-left', '16px');
  await expect(banner).toHaveCSS('padding-right', '16px');
  expect(await banner.boundingBox()).toMatchObject({ x: 0, width: 320 });
});
