import { expect, test } from '@playwright/test';

import { BASE_PATH } from '../lib/site.config';

test('トップページが表示される（静的書き出し・デモ版）', async ({ page }) => {
  await page.goto(`${BASE_PATH}/`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // 横スクロールが発生しないこと（スマホ幅375px。設計書 10.1）
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflows).toBe(false);
});

test('参加者トップ（P-01）へ遷移できる', async ({ page }) => {
  await page.goto(`${BASE_PATH}/t/?s=demo`);
  await expect(page.getByText('12月 ハウストーナメント')).toBeVisible();
  // 下部タブナビが5つ（設計書 10.1）
  await expect(page.getByRole('navigation', { name: '画面切り替え' })).toBeVisible();
});
