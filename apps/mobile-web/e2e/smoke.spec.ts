/**
 * 모바일 웹 스모크 (0-5 계획 6장 5단계) — MSW 개발 모드(`vite --mode mock`)에서 실제 브라우저(390 폭)로 본다.
 * - 첫 탭·전체 화면 상태(L-S5c·L-S6c·L-S6d·L-S9)·시작 오류가 뜨고 가로로 넘치지 않는다
 * - 토큰 적용: 글꼴·배경·글자색, 상태 화면 버튼의 Primary·Secondary 모양(design-system 7.1)이 토큰 값과 같다
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** CSS 변수(토큰)를 실제 색 값으로 */
async function tokenColor(page: Page, name: string): Promise<string> {
  return page.evaluate((token) => {
    const probe = document.createElement('div');
    probe.style.color = `var(${token})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);
}

/** 버튼 모양이 토큰과 같은지: Primary = 채운 배경 / Secondary = 테두리 */
async function expectVariant(page: Page, button: Locator, variant: 'primary' | 'secondary') {
  await expect(button).toHaveAttribute('data-variant', variant);
  const style = await button.evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, border: s.borderTopColor };
  });
  if (variant === 'primary') {
    expect(style.bg).toBe(await tokenColor(page, '--color-action-primary'));
  } else {
    expect(style.bg).toBe(await tokenColor(page, '--color-action-secondary-bg'));
    expect(style.border).toBe(await tokenColor(page, '--color-action-secondary-border'));
  }
}

test('학부모: 첫 탭 출석(L-D1)', async ({ page }) => {
  await page.goto('/?mock=parent-ready');
  await expect(page.getByText('출석 화면은 Phase 3-2에서 만들 예정이에요.')).toBeVisible();
  await expect(page).toHaveURL(/\/attendance$/);
  await noHorizontalOverflow(page);
});

test('토큰 적용: 글꼴·글자색·콘텐츠 배경', async ({ page }) => {
  await page.goto('/attendance?mock=student-ready');
  await expect(page.getByText('출석 화면은 Phase 3-1에서 만들 예정이에요.')).toBeVisible();
  const styles = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const main = document.getElementById('main-content');
    return {
      fontFamily: body.fontFamily,
      bodyColor: body.color,
      mainBg: main ? getComputedStyle(main).backgroundColor : '',
    };
  });
  expect(styles.fontFamily).toContain('Pretendard');
  expect(styles.bodyColor).toBe(await tokenColor(page, '--color-text-primary'));
  expect(styles.mainBg).toBe(await tokenColor(page, '--color-bg-page'));
});

const fullStates = [
  {
    mock: 'student-consent',
    title: '보호자 동의를 기다리고 있어요',
    buttons: [
      ['새로고침', 'primary'],
      ['로그아웃', 'secondary'],
    ],
  },
  {
    mock: 'parent-suspended',
    title: '이용이 정지된 학원이에요',
    buttons: [['로그아웃', 'secondary']],
  },
  {
    mock: 'parent-suspended-multi',
    title: '이용이 정지된 학원이에요',
    buttons: [
      ['다른 학원 선택', 'primary'],
      ['로그아웃', 'secondary'],
    ],
  },
  {
    mock: 'parent-inactive',
    title: '이 학원을 더 이상 이용할 수 없어요',
    buttons: [
      ['다른 학원 선택', 'primary'],
      ['로그아웃', 'secondary'],
    ],
  },
  {
    mock: 'membership-inactive-null',
    title: '이 학원을 더 이상 이용할 수 없어요',
    buttons: [
      ['가족 코드로 학원 추가', 'primary'],
      ['로그아웃', 'secondary'],
    ],
  },
  {
    mock: 'no-academy',
    title: '이용할 수 있는 학원이 없어요',
    buttons: [
      ['가족 코드로 학원 추가', 'primary'],
      ['로그아웃', 'secondary'],
    ],
  },
] as const;

for (const state of fullStates) {
  test(`전체 화면 상태(${state.mock}): 버튼 모양·폭 100%·주 버튼이 위`, async ({ page }) => {
    await page.goto(`/?mock=${state.mock}`);
    await expect(page.getByRole('heading', { level: 1, name: state.title })).toBeVisible();
    await expect(page).toHaveURL(/\/status$/);
    await expect(page.getByRole('button')).toHaveCount(state.buttons.length);

    let previousBottom = 0;
    for (const [name, variant] of state.buttons) {
      const button = page.getByRole('button', { name });
      await expectVariant(page, button, variant);
      const box = await button.boundingBox();
      // 폭 100%: 버튼 폭 = 버튼 묶음 폭. 좌우 여백 40씩(틀 16 + StateScreen 24 — 00-layout 4장 머리) → 390 − 80 = 310
      const actions = await button.locator('xpath=..').boundingBox();
      expect(box?.width).toBe(actions?.width);
      expect(box?.width).toBe((page.viewportSize()?.width ?? 0) - 80);
      expect(box?.y ?? 0).toBeGreaterThanOrEqual(previousBottom);
      previousBottom = (box?.y ?? 0) + (box?.height ?? 0);
    }
    await noHorizontalOverflow(page);
  });
}

test('전체 화면 상태의 아직 없는 버튼 → L-D1(개발용), [뒤로]로 돌아온다', async ({ page }) => {
  await page.goto('/?mock=no-academy');
  await page.getByRole('button', { name: '가족 코드로 학원 추가' }).click();
  await expect(
    page.getByText('가족 코드로 학원 추가 화면은 Phase 1-4에서 만들 예정이에요.'),
  ).toBeVisible();
  await expect(page.getByText('개발용')).toBeVisible();
  await noHorizontalOverflow(page);
  await page.getByRole('button', { name: '뒤로' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: '이용할 수 있는 학원이 없어요' }),
  ).toBeVisible();
});

test('L-D1 왕복을 되풀이해도 기록이 쌓이지 않고, 브라우저 뒤로는 L-D1 → 상태 화면 → 앱 밖 (tester C1-4 B-2)', async ({
  page,
}) => {
  const status = page.getByRole('heading', { level: 1, name: '이용할 수 있는 학원이 없어요' });
  const preparing = page.getByRole('heading', { level: 1, name: '이 화면은 준비 중이에요' });
  const openPreparing = async () => {
    await page.getByRole('button', { name: '가족 코드로 학원 추가' }).click();
    await expect(preparing).toBeVisible();
  };
  const pressBack = async () => {
    await page.getByRole('button', { name: '뒤로' }).click();
    await expect(status).toBeVisible();
  };
  const historyLength = () => page.evaluate(() => window.history.length);

  await page.goto('/?mock=no-academy'); // 기록: about:blank → 앱
  await expect(status).toBeVisible();
  await openPreparing();
  await pressBack();
  const length = await historyLength();
  for (let round = 0; round < 3; round += 1) {
    await openPreparing();
    await pressBack();
  }
  expect(await historyLength()).toBe(length);

  // 브라우저 뒤로: L-D1 → 상태 화면 ([뒤로]와 같음)
  await openPreparing();
  await page.goBack();
  await expect(status).toBeVisible();

  // L-D1에서 새로고침한 뒤에도 [뒤로]는 기록을 되돌린다
  await openPreparing();
  await page.reload();
  await expect(preparing).toBeVisible();
  await pressBack();
  expect(await historyLength()).toBe(length);

  // 상태 화면에서 브라우저 뒤로 한 번 → 앱 밖 (같은 상태 화면이 다시 나오는 헛뒤로 없음)
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('L-D1 [뒤로]를 마우스로 더블클릭해도 한 번만 되돌린다 — 앱 밖으로 나가지 않음 (QA Y-2 — chromium에서 재현)', async ({
  page,
}) => {
  await page.goto('/?mock=no-academy');
  await page.getByRole('button', { name: '가족 코드로 학원 추가' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: '이 화면은 준비 중이에요' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '뒤로' }).dblclick();
  // 두 번째 되돌리기가 늦게 반영될 수 있어, 상태 화면에서 다시 L-D1을 열 수 있는지까지 본다
  await expect(
    page.getByRole('heading', { level: 1, name: '이용할 수 있는 학원이 없어요' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '가족 코드로 학원 추가' }).click();
  await expect(page).toHaveURL(/\/status\?screen=add-academy$/);
});

test('시작 오류는 전체 화면 L-S3a (main + h1), [다시 시도] Secondary', async ({ page }) => {
  await page.goto('/grades?mock=refresh-error');
  await expect(
    page
      .getByRole('main')
      .getByRole('heading', { level: 1, name: '일시적인 문제로 화면을 불러오지 못했어요' }),
  ).toBeVisible();
  await expectVariant(page, page.getByRole('button', { name: '다시 시도' }), 'secondary');
  await noHorizontalOverflow(page);
});
