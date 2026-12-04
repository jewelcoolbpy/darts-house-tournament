import type { NextConfig } from 'next';

import { BASE_PATH } from './lib/site.config';

// GitHub Pages（静的ホスティング）向け設定（設計書 11）。
// サーバー機能は使わないので output: 'export' で静的書き出しする。
const nextConfig: NextConfig = {
  output: 'export',
  // プロジェクトサイトはサブパス配信。basePath は lib/site.config.ts の1か所で管理
  basePath: BASE_PATH,
  trailingSlash: true,
  images: { unoptimized: true },
  // ドメインパッケージは TypeScript ソースのまま解決する（設計書 11.3）
  transpilePackages: ['@darts/domain'],
};

export default nextConfig;
