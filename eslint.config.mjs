// @ts-check
import js from '@eslint/js';
import nextConfig from 'eslint-config-next/core-web-vitals';
import tseslint from 'typescript-eslint';

/** apps/web（Next.js）に適用するファイル */
const WEB_FILES = ['apps/web/**/*.{js,jsx,mjs,ts,tsx}'];
/** packages/domain（純粋なドメイン層）に適用するファイル */
const DOMAIN_FILES = ['packages/domain/**/*.ts'];
/** DB のテストと seed 生成スクリプト（Node で動かす） */
const DB_FILES = ['supabase/**/*.ts'];

/**
 * eslint-config-next はリポジトリ直下に Next.js アプリがある前提の files/ignores を持つため、
 * モノレポ用に apps/web へスコープし直す。
 */
const nextForWeb = nextConfig.map((entry) => {
  // 無視設定だけのエントリ（.next/** など）はパスを apps/web 配下に読み替える
  if (Object.keys(entry).length === 1 && entry.ignores) {
    return { ignores: entry.ignores.map((pattern) => `apps/web/${pattern}`) };
  }
  return {
    ...entry,
    files: WEB_FILES,
    // @next/next の一部ルールは Next.js アプリの位置を知る必要がある
    settings: { ...entry.settings, next: { rootDir: 'apps/web' } },
  };
});

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/*.tsbuildinfo',
      'apps/web/next-env.d.ts',
    ],
  },

  {
    files: [...WEB_FILES, ...DOMAIN_FILES, ...DB_FILES, '*.mjs', '*.mts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
    },
  },

  ...nextForWeb,

  {
    // ドメイン層の制約を lint で守る（CLAUDE.md / 設計書 11.2）
    files: DOMAIN_FILES,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'next', 'next/*', '@supabase/*', '@darts/web'],
              message:
                'ドメイン層は React / Next / Supabase を import しない（CLAUDE.md、設計書 11.2）',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: '乱数は必ず引数で受け取った Rng を使う（CLAUDE.md、設計書 11.2）',
        },
      ],
    },
  },

  {
    files: ['packages/domain/**/*.test.ts', 'apps/web/e2e/**/*.ts', 'supabase/**/*.ts'],
    rules: {
      // テストでは意図的に any を使うことがある
      '@typescript-eslint/no-explicit-any': 'off',
      // SQL 文字列を組み立てるため、テストでは非 null アサーションを許す
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
