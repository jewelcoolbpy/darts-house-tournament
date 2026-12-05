import { expect, test } from '@playwright/test';

import { BASE_PATH } from '../lib/site.config';

test('P-05 トーナメント表：初期表示は線でつながった表（ピルとSVGの線）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_PATH}/t/bracket/?s=demo`);

  await expect(page.getByRole('heading', { name: '決勝トーナメント' })).toBeVisible();

  // 勝ち上がりの線（SVG path）が描かれている
  expect(await page.locator('svg path').count()).toBeGreaterThan(0);

  // 出場者ピル（タップできるボタン）がある
  expect(await page.getByRole('button').filter({ hasText: '田中 / 伊藤' }).count()).toBeGreaterThan(0);

  // ページ自体は横スクロールしない（表は内側のスクロール領域に収める）
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflows).toBe(false);
});

test('P-05 ピルをタップすると詳細シートが開く', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_PATH}/t/bracket/?s=demo`);
  // 静的書き出しはハイドレーション完了前のクリックが no-op になりうるので届くまで再試行
  await expect(async () => {
    await page.getByRole('button').filter({ hasText: '田中 / 伊藤' }).first().click({ timeout: 1500 });
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
});

test('P-05 セグメントで「ラウンドごと」の一覧に切り替えられる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_PATH}/t/bracket/?s=demo`);
  await expect(async () => {
    await page.getByRole('tab', { name: 'ラウンドごと' }).click({ timeout: 1500 });
    await expect(page.getByRole('heading', { name: '準々決勝' })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
});
