import { defineConfig, devices } from '@playwright/test';

import { BASE_PATH } from './lib/site.config';

const PORT = 3100;
const baseURL = `http://127.0.0.1:${PORT}`;
// GitHub Pages のサブパス配信（output:'export'）を E2E でも再現する
const APP_URL = `${baseURL}${BASE_PATH}/`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  // CI では直列実行（exactOptionalPropertyTypes のため undefined は渡さない）
  ...(process.env['CI'] ? { workers: 1 } : {}),
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : [['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    trace: 'on-first-retry',
  },
  projects: [
    {
      // 参加者画面は幅375pxで確認する（CLAUDE.md / 設計書 15.4）
      name: 'mobile-375',
      use: { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } },
    },
    {
      // 管理画面はタブレット・PC幅でも確認する（設計書 10章）
      name: 'desktop',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // output:'export' のため next start は使えない。out/ を basePath 配下で配信する
    command: `pnpm run build && node e2e/serve-static.mjs`,
    url: APP_URL,
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000,
    env: { NEXT_PUBLIC_DEMO: '1', NEXT_PUBLIC_BASE_PATH: BASE_PATH, PORT: String(PORT) },
  },
});
