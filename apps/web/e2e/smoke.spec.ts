/**
 * 웹 스모크 (0-5 계획 6장 4단계) — MSW 개발 모드(`vite --mode mock`)에서 실제 브라우저로 본다.
 * - 1280·768·360 폭: 골격 형태(펼침·레일·서랍)와 가로 넘침 없음
 * - 토큰 적용(0-5 A에서 넘긴 항목): 계산된 스타일이 토큰 값과 같은지
 */
import { expect, test, type Page } from '@playwright/test';

/** 문서와 콘텐츠 스크롤 영역(.main) 모두 가로로 넘치지 않는지 (00-layout 2.4 — QA B-15) */
async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const main = document.querySelector<HTMLElement>('[data-scroll-container="main"]');
    const inner = main ? main.scrollWidth - main.clientWidth : 0;
    return Math.max(doc, inner);
  });
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('원장 골격', () => {
  test('1280: 펼친 사이드 내비 240·헤더 64', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?mock=chief-ready');
    await expect(page.getByRole('heading', { level: 1, name: '구성원' })).toBeVisible();
    const side = page.getByRole('complementary');
    expect((await side.boundingBox())?.width).toBe(240);
    expect((await page.locator('header').boundingBox())?.height).toBe(64);
    await noHorizontalOverflow(page);
  });

  test('768: 레일 72', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto('/members?mock=chief-ready');
    await expect(page.getByRole('heading', { level: 1, name: '구성원' })).toBeVisible();
    expect((await page.getByRole('complementary').boundingBox())?.width).toBe(72);
    await noHorizontalOverflow(page);
  });

  test('360: 서랍', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/members?mock=chief-ready');
    await expect(page.getByRole('heading', { level: 1, name: '구성원' })).toBeVisible();
    await expect(page.getByRole('complementary')).toHaveCount(0);
    await page.getByRole('button', { name: '메뉴 열기' }).click();
    await expect(page.getByRole('dialog', { name: '메뉴' })).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test('토큰 적용: 배경·글꼴·선택 메뉴 색', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/members?mock=chief-ready');
    const heading = page.getByRole('heading', { level: 1, name: '구성원' });
    await expect(heading).toBeVisible();
    const styles = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const body = getComputedStyle(document.body);
      const active = document.querySelector('a[aria-current="page"]');
      const probe = document.createElement('div');
      document.body.append(probe);
      const resolve = (name: string) => {
        probe.style.color = `var(${name})`;
        return getComputedStyle(probe).color;
      };
      const result = {
        fontFamily: body.fontFamily,
        bodyColor: body.color,
        textPrimary: resolve('--color-text-primary'),
        activeBg: active ? getComputedStyle(active).backgroundColor : '',
        selectedBg: resolve('--color-bg-selected'),
        tokenDefined: root.getPropertyValue('--color-action-primary').trim() !== '',
      };
      probe.remove();
      return result;
    });
    expect(styles.tokenDefined).toBe(true);
    expect(styles.fontFamily).toContain('Pretendard');
    expect(styles.bodyColor).toBe(styles.textPrimary);
    expect(styles.activeBg).toBe(styles.selectedBg);
  });
});

test('상태 화면: 원장 승인 대기 (360에서도 넘침 없음)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/?mock=chief-pending');
  await expect(
    page.getByRole('heading', { level: 1, name: '학원 등록을 검토하고 있어요' }),
  ).toBeVisible();
  await noHorizontalOverflow(page);
});

test('시작 오류는 전체 화면 틀 (위 막대 + main + h1) — QA B-1', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/members?mock=refresh-error');
  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { level: 1, name: '일시적인 문제로 화면을 불러오지 못했어요' }),
  ).toBeVisible();
  await expect(page.getByText('아카데미 다이어리')).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveCount(0);
});

test('메뉴를 옮기면 콘텐츠 스크롤이 맨 위로, 헤더 그림자도 없어진다 — QA B-7', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/members?mock=chief-ready');
  await expect(page.getByRole('heading', { level: 1, name: '구성원' })).toBeVisible();
  const scroller = page.locator('[data-scroll-container="main"]');
  // 긴 화면 흉내: 콘텐츠 영역에 높은 상자를 넣고 스크롤
  await page.evaluate(() => {
    const filler = document.createElement('div');
    filler.style.height = '3000px';
    document.getElementById('main-content')?.append(filler);
    const main = document.querySelector<HTMLElement>('[data-scroll-container="main"]');
    main?.scrollTo(0, 1500);
  });
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(page.locator('header')).toHaveAttribute('data-scrolled', 'true');
  await page.getByRole('link', { name: '청구서' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '청구서' })).toBeVisible();
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(page.locator('header')).not.toHaveAttribute('data-scrolled');
});
