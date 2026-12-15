/**
 * 요청 시간 초과 회귀 (tester C1-4 B-3) — 세션 조회가 응답하지 않으면 15초 시간 초과 → 재시도 1회 → L-S3a.
 * WebKit(Safari·iOS 웹뷰)은 `AbortSignal.any`로 묶은 신호를 GC로 거둬 시간 초과가 걸리지 않았다(끝없는 "불러오는 중").
 * - GC가 언제 도는지에 따라 재현이 갈리므로, 첫 요청을 기다리는 동안 페이지에서 메모리를 할당해 GC를 일으킨다
 *   (실제 앱은 화면을 그리며 계속 할당한다). 이것 없이는 수정 전 코드도 통과할 때가 있었다.
 * - 실제 시간 초과를 그대로 기다린다: 15초 × 2 + 재시도 간격 1초 ≈ 32초.
 * - 쿼리는 취소 신호를 넘기므로(`sessionQueryOptions`) 앱 시작 세션 조회가 그 경로를 지난다.
 */
import { expect, test } from '@playwright/test';

test('세션 조회가 응답하지 않으면 시간 초과·재시도 뒤 L-S3a (약 32초)', async ({ page }) => {
  test.setTimeout(60_000);
  const sessionRequest = page.waitForRequest('**/api/v1/auth/session');
  await page.goto('/?mock=session-timeout');
  await sessionRequest;
  // 첫 요청이 걸려 있는 동안(시간 초과 15초 전) 짧게 사는 객체를 많이 만들어 GC를 여러 번 일으킨다
  await page.evaluate(async () => {
    for (let round = 0; round < 40; round += 1) {
      let junk: { n: number; s: string }[] | null = [];
      for (let i = 0; i < 100_000; i += 1) junk.push({ n: i, s: `x${i}` });
      junk = null;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
  await expect(
    page.getByRole('heading', { level: 1, name: '일시적인 문제로 화면을 불러오지 못했어요' }),
  ).toBeVisible({ timeout: 40_000 });
});
