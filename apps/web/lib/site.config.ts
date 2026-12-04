/**
 * 公開先の設定はここ1か所に集約する（設計書 11.3）。
 * 将来アカウント名やリポジトリ名が変わってもここだけ直せばよい。
 * next.config.ts と アプリ本体の両方がこの値を参照する。
 */
export const SITE = {
  owner: 'jewelcoolbpy',
  repo: 'darts-house-tournament',
} as const;

/** GitHub Pages のプロジェクトサイトはサブパス配信になる（/<repo>） */
export const BASE_PATH = `/${SITE.repo}`;

/** 公開URL（QR・共有・canonical に使う） */
export const PUBLIC_URL = `https://${SITE.owner}.github.io/${SITE.repo}/`;

/** Supabase 接続先（本番は環境変数。デモ版は未設定＝DB接続なし） */
export const SUPABASE_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? '';
export const SUPABASE_ANON_KEY = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] ?? '';

/** デモ版（サンプルデータで動く・DB接続なし）かどうか */
export const IS_DEMO = process.env['NEXT_PUBLIC_DEMO'] === '1';
