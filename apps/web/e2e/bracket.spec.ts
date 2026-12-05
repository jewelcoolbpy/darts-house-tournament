import { expect, test } from '@playwright/test';

import { BASE_PATH } from '../lib/site.config';

test('P-05 トーナメント表：初期表示は線でつながった表（枠とSVGの線）', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_PATH}/t/bracket/?s=demo`);

  // 既定セグメントは「トーナメント表」
  await expect(page.getByRole('heading', { name: '決勝トーナメント' })).toBeVisible();

  // 勝ち上がりの線（SVG path）が描かれている
  const lineCount = await page.locator('svg path').count();
  expect(lineCount).toBeGreaterThan(0);

  // 試合の枠（タップできるボタン）が複数ある
  const boxes = await page.getByRole('button').filter({ hasText: '田中 / 伊藤' }).count();
  expect(boxes).toBeGreaterThan(0);

  // ページ自体は横スクロールしない（表は内側のスクロール領域に収める）
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflows).toBe(false);
});

test('P-05 試合の枠をタップすると詳細シートが開く', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_PATH}/t/bracket/?s=demo`);
  await page.getByRole('button').filter({ hasText: '田中 / 伊藤' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('P-05 セグメントで「ラウンドごと」の一覧に切り替えられる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE_PATH}/t/bracket/?s=demo`);
  await page.getByRole('tab', { name: 'ラウンドごと' }).click();
  await expect(page.getByRole('heading', { name: '準々決勝' })).toBeVisible();
});
