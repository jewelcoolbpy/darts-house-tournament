# CLAUDE.md

## プロジェクト
ダーツのハウストーナメント管理Webアプリ。機能仕様は docs/design.md、デザインは docs/design-system.md が唯一の正。
最終統合指示は darts-house-tournament-final-prompt.md。
GitHub Pages で公開する静的サイト（Next.js の output: 'export'）＋ Supabase。

## ルール
- 仕様とコードが食い違う場合は実装を止めて質問する。仕様を勝手に変えない
- UI を作る・変える時は必ず docs/design-system.md と design-reference/ の参照画像を確認し、apps/web/styles/tokens.css のトークン経由で実装する（色・余白・角丸・影・文字の直書き禁止）。確定色 #09ADB4 / #FFFFFF / #58BEC4 は無断変更しない。ライト単一テーマ（ダーク廃止）
- 対戦カード生成・順位計算・ブラケット生成・試合順は packages/domain に純粋関数で書く。React / Supabase を import しない
- 乱数は必ず引数の Rng を使う（Math.random 禁止）
- ドメイン関数を追加・変更したら Vitest のテストも書く。pnpm test が通らない状態で完了としない
- サーバー（Server Actions / Route Handlers / サーバー側Cookie）は使わない。アプリは静的書き出し（output: 'export'）
- DBへの書き込みは SECURITY DEFINER の RPC のみ。クライアントから元テーブルに insert/update しない。RPCは呼び出し元（スタッフは auth.uid、参加者はトークン）と入力をRPC内で必ず確認する
- 新しい RPC を追加したら、呼べないはずの立場（anon／別店舗のスタッフ／トークンなし／期限切れトークン／他チームのトークン）から呼ぶと拒否されることを pgTAP の負のテストで必ず追加する
- service_role key はリポジトリにも配布物にも置かない。ブラウザに渡すのは Supabase URL と anon key だけ
- XSS対策：全ページの `<head>` に CSP の meta タグを置き script-src/connect-src を自サイト・自分の Supabase に限定する。dangerouslySetInnerHTML は使わない
- スキーマ変更は supabase/migrations に新しいマイグレーションを追加する（既存ファイルを編集しない）
- 動的ルートは使わずクエリ文字列（/t/?s=slug など）。basePath と公開URLは apps/web/lib/config.ts の1か所で管理
- UI 文言は日本語。文言は apps/web/lib/messages.ts に集約
- 参加者画面は幅375pxで必ず確認。タップ領域48px以上
- コミットメッセージに機能ID（F-xxx）を含める

## コマンド
pnpm dev / pnpm build（静的書き出し）/ pnpm test / pnpm test:db / pnpm test:e2e / pnpm lint / pnpm typecheck / supabase db reset
