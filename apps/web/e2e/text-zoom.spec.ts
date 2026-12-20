/**
 * 글자 크기를 키워도 버튼 글자가 버튼 밖으로 넘치지 않는다 (tester C1-4 B-1, design-system 7.1 "글자가 버튼보다 길 때"·5.1·8장).
 * - 좁은 창 360(design-system 7.1 — 웹은 좁은 창 360에서 본다), 루트 글자 100·150·200%(tester 재현 방법 `document.documentElement.style.fontSize`)
 * - 상태 화면 버튼 줄은 자리가 모자라면 버튼째 다음 줄로(00-layout 4장 머리), 버튼 글자는 버튼 **내용 상자**(테두리·좌우 안쪽 여백을 뺀 폭) 안·어절 안 쪼개짐 없음
 * - 버튼 높이 = 한 줄일 때 크기 표 값(웹 md 40) + 늘어난 줄 수 × 글자 줄 높이
 * - 화면 가장자리 좌우 여백은 px — 전체 화면 틀 본문 16 + 카드 테두리 1 + 상태 블록 24, 콘텐츠 32 / 24 / 16, 헤더 시작선 = 콘텐츠 시작선
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

/** 글꼴을 다 받고 한 번 그린 뒤에 잰다 (측정 흔들림 방지) */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/** 좌우 안쪽 여백 [왼쪽, 오른쪽] */
const paddingX = (locator: Locator) =>
  locator.evaluate((el) => [getComputedStyle(el).paddingLeft, getComputedStyle(el).paddingRight]);

async function setTextZoom(page: Page, percent: number) {
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = `${size}%`;
  }, percent);
  await settle(page);
}

async function open(page: Page, url: string, title: string, width: number, zoom: number) {
  await page.setViewportSize({ width, height: 740 });
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await settle(page);
  await setTextZoom(page, zoom);
}

/** 버튼마다 글자(숨은 진행 문구 겹 포함)를 어절 단위로 재어 버튼 안에 있는지 본다 */
async function measureButtons(page: Page, selector: string) {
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
          isButton: button.getAttribute('data-slot') === 'button', // packages/ui Button
          words, // 잰 어절 수 — 0이면 아무것도 재지 못한 것(빈 글자로 통과하지 않게)
          overflow, // 글자가 내용 상자(좌우: 테두리·안쪽 여백 안 / 위아래: 테두리 안)를 넘은 최대 거리(px)
          // 글자를 직접 담은 칸(label 등)이 줄을 바꾸지 않고 넘친 폭
          labelOverflow: Math.max(0, ...[...holders].map((h) => h.scrollWidth - h.clientWidth)),
          splitWords, // 줄이 바뀌며 둘로 나뉜 어절 (조각들의 top 좌표가 다름)
          lines: Math.max(0, ...[...groups.values()].map(distinct)), // 글자 줄 수 (겹이 있으면 많은 쪽)
          offCenter, // 줄 가운데가 글자 칸 가운데에서 벗어난 최대 거리(px) — 여러 줄은 가운데 정렬(7.1)
          left: box.left,
          right: box.right,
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
  expect(button.isButton, `${button.label} packages/ui Button`).toBe(true);
  expect(button.height, `${button.label} 높이(${button.lines}줄)`).toBeCloseTo(
    button.minHeight + (button.lines - 1) * button.lineHeight,
    0,
  );
}

/**
 * 콘텐츠(main)가 화면 밖으로, 또는 안에서 가로로 넘치지 않는지 (00-layout 2.4).
 * 전체 화면 틀의 위 막대(로고·워드마크·아바타)는 좁은 창 + 글자 200%에서 수정 전부터 화면 밖으로 넘친다 —
 * 버튼이 아니라 이번 범위(B-1) 밖이고 설계 판단이 필요해 검사하지 않는다(frontend 보고서 질문).
 * 앱 헤더는 좌우 여백을 px로 바꿔 360·200%에서 넘치지 않는다 — 아래 헤더 시험에서 따로 본다
 */
async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>('main');
    if (!main) return Infinity;
    return Math.max(
      main.getBoundingClientRect().right - document.documentElement.clientWidth,
      main.scrollWidth - main.clientWidth,
    );
  });
  expect(overflow).toBeLessThanOrEqual(0);
}

/** 상태 화면 버튼 줄 (packages/ui StateScreen) */
const ACTIONS = '[data-slot="state-screen-actions"]';

const fullStates = [
  { screen: 'L-S5a', mock: 'chief-pending', title: '학원 등록을 검토하고 있어요' },
  { screen: 'L-S5b', mock: 'teacher-pending-multi', title: '원장님의 승인을 기다리고 있어요' },
  { screen: 'L-S6a', mock: 'chief-rejected', title: '학원 등록이 반려됐어요' },
  { screen: 'L-S9', mock: 'no-academy', title: '웹에서 이용할 수 있는 학원이 없어요' },
] as const;

for (const state of fullStates) {
  for (const zoom of [100, 150, 200] as const) {
    test(`${state.screen} 폭 360·글자 ${zoom}%: 버튼째 줄넘김, 버튼 글자가 버튼 안, 좌우 여백 px`, async ({
      page,
    }) => {
      await open(page, `/?mock=${state.mock}`, state.title, 360, zoom);

      // 버튼 줄 = 360 − (본문 16 + 카드 테두리 1 + 상태 블록 24) × 2 = 278 (왼쪽 41) — 글자를 키워도 그대로
      const row = await page.locator(ACTIONS).boundingBox();
      expect(row?.x).toBe(41);
      expect(row?.width).toBe(278);

      const buttons = await measureButtons(page, `${ACTIONS} > button`);
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) {
        expectButtonFits(button);
        // 버튼째 줄넘김: 어떤 버튼도 버튼 줄(41 ~ 319) 밖으로 나가지 않는다
        expect(button.left, `${button.label} 버튼 줄 왼쪽 밖으로`).toBeGreaterThanOrEqual(41);
        expect(button.right, `${button.label} 버튼 줄 오른쪽 밖으로`).toBeLessThanOrEqual(319);
        if (zoom === 100) {
          // 글자 100%에서는 한 줄(design-system 9.2), 한 줄 높이는 크기 표 그대로 웹 md 40(7.1)
          expect(button.lines, `${button.label} 줄 수`).toBe(1);
          expect(button.height, `${button.label} 한 줄 높이`).toBe(40);
        }
      }
      // 위 막대 좌우 16 (좁은 창)
      const bar = page.getByText('아카데미 다이어리').locator('xpath=..');
      expect(await paddingX(bar)).toEqual(['16px', '16px']);
      await noHorizontalOverflow(page);
    });
  }
}

/*
 * [새로고침] 진행 상태 — 세션 조회가 2초 걸리는 목 시나리오로 실제로 누른다.
 * 폭 360에서는 두 겹(새로고침 / 스피너 + 새로고침 중)이 모두 한 줄. 폭 320(WCAG 1.4.10 리플로 폭)·글자 200%에서는
 * 버튼 줄 238이 진행 겹보다 좁아 진행 겹만 두 줄 → 누르기 전부터 두 줄 높이를 잡아 두어 눌러도 크기가 같다
 */
for (const { width, lines } of [
  { width: 360, lines: 1 },
  { width: 320, lines: 2 },
] as const) {
  test(`[새로고침]을 눌러 "새로고침 중"이 되어도 버튼 크기·옆 버튼 위치가 같다 — 폭 ${width}·글자 200% (7.1 loading)`, async ({
    page,
  }) => {
    await open(page, '/?mock=chief-pending-slow', '학원 등록을 검토하고 있어요', width, 200);
    const refresh = page.getByRole('button', { name: '새로고침' });
    // 두 버튼의 크기와 서로의 위치 (누르면 화면이 스크롤될 수 있어 페이지 좌표 대신 두 버튼 사이 거리로 비교)
    const geometry = async () => {
      const [a, b] = await Promise.all([
        page.locator(`${ACTIONS} > button`).first().boundingBox(),
        page.getByRole('button', { name: '로그아웃' }).boundingBox(),
      ]);
      if (!a || !b) throw new Error('버튼을 찾지 못했어요');
      return {
        refresh: { x: a.x, width: a.width, height: a.height },
        logout: { dx: b.x - a.x, dy: b.y - a.y, width: b.width, height: b.height },
      };
    };
    const before = await geometry();
    // 누르기 전에도 숨은 진행 겹까지 재서 높이 = 줄이 많은 겹
    const [idle] = await measureButtons(page, `${ACTIONS} > button`);
    expect(idle).toBeDefined();
    expect(idle!.lines).toBe(lines);
    expectButtonFits(idle!);

    await refresh.click();
    const busy = page.getByRole('button', { name: '새로고침 중' });
    await expect(busy).toHaveAttribute('aria-busy', 'true');
    await settle(page);
    expect(await geometry()).toEqual(before);
    const [measured] = await measureButtons(page, '[aria-busy="true"]');
    expect(measured).toBeDefined();
    expectButtonFits(measured!);

    // 진행 상태가 끝나면 원래 글자로 돌아오고 크기도 그대로
    await expect(refresh).toBeVisible({ timeout: 5_000 });
    await settle(page);
    expect(await geometry()).toEqual(before);
    await noHorizontalOverflow(page);
  });
}

for (const { width, padding } of [
  { width: 1280, padding: 32 },
  { width: 1024, padding: 24 },
  { width: 360, padding: 16 },
] as const) {
  test(`폭 ${width}·글자 200%: 콘텐츠 좌우 여백 ${padding}, 헤더 시작선 = 콘텐츠 시작선 (00-layout 2.1·2.4)`, async ({
    page,
  }) => {
    await open(page, '/members?mock=chief-ready', '구성원', width, 200);
    const edges = await page.evaluate(() => {
      const startOf = (el: Element) =>
        el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
      const header = document.querySelector('header') as HTMLElement;
      const content = document.getElementById('main-content') as HTMLElement;
      const s = getComputedStyle(content);
      return {
        content: [s.paddingLeft, s.paddingRight],
        headerRight: getComputedStyle(header).paddingRight,
        headerStart: startOf(header),
        contentStart: startOf(content),
        headerOverflow: header.scrollWidth - header.clientWidth,
      };
    });
    expect(edges.content).toEqual([`${padding}px`, `${padding}px`]);
    // 헤더 왼쪽 = 콘텐츠 좌우와 같은 값, 오른쪽 24(창 폭과 상관없이) — design-system 5.1
    expect(edges.headerStart).toBe(edges.contentStart);
    expect(edges.headerRight).toBe('24px');
    // 헤더 안 메뉴·알림·아바타가 헤더 밖으로 넘치지 않는다 (좁은 창 360: 16 + 24 여백이라 자리가 남는다)
    expect(edges.headerOverflow).toBeLessThanOrEqual(0);
    await noHorizontalOverflow(page);
  });
}

test('폭 360·글자 200%: 알림 패널 최대 폭 = 화면 − 24 (00-layout 2.6)', async ({ page }) => {
  await open(page, '/members?mock=chief-ready', '구성원', 360, 200);
  await page.getByRole('button', { name: '알림' }).click();
  const panel = page.getByRole('dialog', { name: '알림' });
  await expect(panel).toBeVisible();
  await settle(page);
  // 대화상자 역할은 팝오버 층(테두리 1px) 안쪽 요소 → 테두리까지 잰 층의 폭
  expect((await panel.locator('xpath=..').boundingBox())?.width).toBe(360 - 24);
});

// 운영자 모드 띠·오프라인 배너는 화면 폭 전체 → 안쪽 좌우 16이 곧 화면 가장자리 여백(design-system 5.1)
test('폭 360·글자 200%: 운영자 모드 띠 좌우 16 (00-layout 2.5)', async ({ page }) => {
  await open(page, '/?mock=admin', '학원 승인', 360, 200);
  const strip = page.getByText('운영자 모드', { exact: true });
  expect(await paddingX(strip)).toEqual(['16px', '16px']);
  expect(await strip.boundingBox()).toMatchObject({ x: 0, width: 360 }); // 글자 시작선 16
});

test('폭 360·글자 200%: 오프라인 배너 좌우 16 (L-S7)', async ({ page, context }) => {
  await open(page, '/members?mock=chief-ready', '구성원', 360, 200);
  await context.setOffline(true);
  const banner = page.locator('[role="status"] > [data-slot="banner"]');
  await expect(banner).toContainText('인터넷 연결이 끊겼어요');
  await settle(page);
  // 공용 Banner 안쪽 여백(rem)보다 앱 규칙(px)이 이긴다
  expect(await paddingX(banner)).toEqual(['16px', '16px']);
  expect(await banner.boundingBox()).toMatchObject({ x: 0, width: 360 });
});
