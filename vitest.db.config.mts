import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // supabase/migrations をそのまま適用して検証する（PGlite = WASM版 PostgreSQL）
    include: ['supabase/tests/**/*.test.ts'],
    environment: 'node',
    // マイグレーション適用に時間がかかるため余裕を持たせる
    testTimeout: 120_000,
    hookTimeout: 120_000,
    pool: 'forks',
  },
});
