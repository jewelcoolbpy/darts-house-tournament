# ダーツ ハウストーナメント管理Webアプリ

仕様は [docs/design.md](docs/design.md) が唯一の正。開発ルールは [CLAUDE.md](CLAUDE.md)。

現在の進捗：**フェーズ2b（GitHub Pages 公開基盤・デモ版）まで実装**（設計書 15.2）

- 公開URL（デモ版）: https://jewelcoolbpy.github.io/darts-house-tournament/
- ホスティングは GitHub Pages（Vercel Hobby が商用不可のため）。Next.js を `output: 'export'` で静的書き出しし、GitHub Actions（`.github/workflows/pages.yml`）でデプロイ
- デモ版は `NEXT_PUBLIC_DEMO=1`・DB接続なし・サンプルデータ（packages/domain で生成）。P-01〜P-07 が動く
- フェーズ2のDB成果物は「サーバーあり（Server Actions）」前提で実装済み。静的化に伴うRPC・権限の作り直しはステップC（未着手）

> フェーズ2の完了条件 `supabase db reset` は Docker / Podman が必要で、この開発環境には入っていない。
> ローカルは PGlite（WASM版 PostgreSQL）で同等の検証を回し、`supabase db reset` と pgTAP は
> CI の `database` ジョブで必須ゲートにしている。初回 push でそのジョブが緑になるまで
> フェーズ2は「完了」ではなく「実装完了」の扱い。詳細は [supabase/tests/README.md](supabase/tests/README.md)。

## 構成

pnpm ワークスペース（設計書 11.3）

| パス | 役割 |
| --- | --- |
| `packages/domain` | 対戦カード生成・順位計算・ブラケット生成・試合順の純粋関数（React / Supabase を import しない） |
| `packages/domain/src/grouping` | `assignGroups`（6.1） |
| `packages/domain/src/roundRobin` | `buildPairs`・`roundRobinPlan`（6.1〜6.3）、`buildRounds`（9.1） |
| `packages/domain/src/standings` | `computeStandings`（7章） |
| `packages/domain/src/bracket` | `seedBracket`・`standardBracketOrder`・`meetingRound`（8.1〜8.4）、`buildBracket`（8.5） |
| `packages/domain/src/scheduling` | `nextMatch`（9.4） |
| `packages/domain/src/matchFormat` | `validateScore`（10.5 / F-503） |
| `apps/web` | Next.js App Router（参加者画面・管理画面・Server Actions） |
| `supabase/migrations` | テーブル・RLS・公開ビュー・Broadcastトリガー・RPC（12章・13章） |
| `supabase/seed` | `seed.sql` の生成スクリプト（packages/domain を使う） |
| `supabase/tests` | DBのテスト（PGlite＋pgTAP の二層） |

## セットアップ

```bash
pnpm install
pnpm --filter @darts/web exec playwright install chromium webkit  # E2E を動かす場合
```

Supabase のローカルスタックには Docker（または Podman）が必要。入っていない環境でも
`pnpm test:db` は動く（PGlite を使うため）。

ローカルで本番相当を確認する手順:

```bash
supabase start      # Docker が必要
supabase db reset   # migrations + seed.sql
supabase test db    # pgTAP
```

スタッフとしてログインしたあと、自分のユーザーを店舗に紐付ける（seed では `store_members` を空にしている）:

```sql
insert into store_members (store_id, user_id, role)
select s.id, u.id, 'owner' from stores s, auth.users u where u.email = '<ログインしたメール>';
```

開発用の大会PINはすべて `1234`。

## コマンド

| コマンド | 内容 |
| --- | --- |
| `pnpm dev` | 開発サーバー（http://localhost:3000） |
| `pnpm test` | Vitest（全パッケージ） |
| `pnpm test:coverage` | packages/domain のカバレッジ（しきい値90%） |
| `pnpm test:e2e` | Playwright（mobile-375 / desktop） |
| `pnpm lint` | ESLint（リポジトリ全体） |
| `pnpm typecheck` | tsc --noEmit（全パッケージ） |
| `pnpm build` | 本番ビルド |
| `pnpm test:db` | DBテスト（PGlite。Docker 不要） |
| `pnpm db:seed:gen` | `supabase/seed.sql` を再生成（packages/domain から生成） |
| `pnpm db:start` / `pnpm db:reset` / `pnpm db:stop` | Supabase ローカルスタック（Docker 必要） |

CI（`.github/workflows/ci.yml`）は lint・typecheck・test・coverage と E2E を実行する。

## バージョン方針とフェーズ0での判断

設計書 11章は「実装開始時点の安定版」を指定している。実際に組み合わせた結果、次の2点だけ最新版を採らず1つ前の安定版に固定した。

- **TypeScript 6.0.3**（最新は 7.0.2）：`typescript-eslint@8.74.0` の peer 範囲が `>=4.8.4 <6.1.0` で、TypeScript 7 は未対応。
- **ESLint 9.39.5**（最新は 10.16.0）：`eslint-config-next@16.4.6` が依存する `eslint-plugin-import` / `eslint-plugin-react` / `eslint-plugin-jsx-a11y` が ESLint 10 に未対応。

いずれも lint 基盤側が追従したら上げる。それ以外（Next 16.4.6 / React 19.3.1 / Tailwind 4.3.5 / Vitest 5.1.2 / Playwright 1.65.1 / Supabase CLI 3.4.0）は最新安定版。

### フェーズ2での判断（DB層）

設計レビュー（Codex）で `HUMAN_REQUIRED` が出たため、次の4点はユーザー判断を仰いで決めた。

- **公開範囲**：12.2（entry_open はエントリーフォームのみ公開 / drawing は準備中表示）と 12.5（draft 以外は anon が読める）が矛盾していたため、
  `public_tournaments` は draft 以外、**競技データ（teams / players / stages / groups / group_teams / boards / matches / rank_overrides）は group_stage 以降**に限定した（F-305「確定前は参加者に非公開」に合わせた）
- **フェーズ2のRPC範囲**：結果系＋状態遷移（`submit_match_result` / `correct_result` / `cancel_result` / `start_match` / `call_match` / `uncall_match` / `withdraw_team`）。
  `publish_draw` / `publish_bracket` / `finalize_group_stage` / `resolve_tie` は呼び出し側を作るフェーズ3・6で共有型と一緒に足す
- **検証**：PGlite（ローカル）＋ `supabase db reset`・pgTAP（CI）の二層
- **anon への露出**：`config.jsonc` の `auto_expose_new_tables` を `false` に明示

実装上の判断:

- **関数の既定権限を二重に閉じる**。PostgreSQL は新規関数の EXECUTE を既定で PUBLIC に与える。
  取り消しには `ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` を
  **スキーマ指定なし**で書く必要がある（`IN SCHEMA public` を付けた形では効かないことを実測で確認した）。
  そのうえでヘルパー関数は `app` スキーマに置き、anon には `app` の USAGE を与えない。
  PostgREST から呼ぶ RPC だけを `public` に置き、個別に revoke / grant する
- **公開ビューは `security_invoker = false`**。anon は元テーブルの権限を持たないため、ビュー所有者権限で読む必要がある（12.5）。
  列は allowlist で書き、元テーブルに列を足しても勝手に公開されないようにしている
- **Broadcast は `private = false`**（公開チャンネル）。未認証の閲覧者が確実に受信できるようにするため。
  payload はテーブル名・行ID・操作だけで情報は漏れない。偽の無効化イベントを送られる可能性があるので、
  クライアントは payload を信じず必ずDBから再取得する（13.3 の300msデバウンス）。
  切り替えは `app.broadcast_private()` の1か所。**フェーズ4で `realtime.setAuth()` 周りを実機確認すること**
- **複合外部キー**で大会をまたいだ参照を防ぐ（別大会の team / board / stage を matches に入れられない）。
  `group_teams` は `tournament_id` 列を持たないためトリガーで同じことを守る
- **`result_logs` は試合単位の操作だけ**（`match_id` が not null のため）。抽選・手動決定は `rank_overrides` が記録先
- **`private_note` の180日削除**は `app.purge_expired_private_notes()` を用意し、pg_cron があれば日次登録する。
  起算点は `event_date`（finished に遷移しない大会でも消えるように）。
  pg_cron が使える環境で登録に失敗したらマイグレーションを失敗させる（握りつぶすと設計書14章の要件が
  静かに未達になるため）。pgTAP でも登録を確認している

### フェーズ1での判断（ドメイン層）

- 7.2 の「負け率」は 12.4 の `CriterionKey` に無いため、内部用の `lossRate` を `EffectiveCriterionKey` に追加して自動置換専用に使う
- 8.4 クロス固定は仕様に例がある構成（各組上位2・偶数組・WCなし）だけ対応し、他は `DomainError('unsupported_seeding')`
- 9.1 の連戦最小化は決定的ヒューリスティック（厳密最小化はしない）。指標は「前ラウンド最後の試合と次ラウンド最初の試合に同じチームが出る回数」
- エラーは文言を持たず `DomainError`（`code` + `details`）で返す。文言は `apps/web/lib/messages.ts` が組む
- ラウンド名も文言を持たず `round.kind`（`final` / `third_place` / `semi_final` / `quarter_final` / `round`）で返す

### その他

- shadcn/ui は Radix ベース（`components.json` の style は `radix-nova`）
- Web フォントは使わずシステムフォント（日本語の可読性確保と、ビルド時の外部取得を避けるため）
- ダークテーマ既定（設計書 10.1）。`<html class="dark">`
