import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // ドメインは純粋関数のみ。DOM もブラウザ API も使わない（設計書 11.2）
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      reporter: ['text', 'lcov'],
      // フェーズ1の完了条件（設計書 15.2）
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
