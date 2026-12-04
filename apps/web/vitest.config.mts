import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Playwright の E2E（e2e/**）は対象外。Vitest は単体テストのみを見る
    include: ['{app,components,lib,server}/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
