# DB のテスト

二層構成になっている。どちらもフェーズ2の完了条件（`supabase db reset` で構築できる／anon で書き込めない）を検証するが、守備範囲が違う。

| 層 | 実行 | 実体 | Docker |
| --- | --- | --- | --- |
| 高速層 | `pnpm test:db` | `*.test.ts`（Vitest＋PGlite） | 不要 |
| 本番相当層 | `supabase db reset` → `supabase test db` | `security_test.sql`（pgTAP） | **必要** |

## 高速層（PGlite）

`helpers.ts` が `../pglite/bootstrap.sql` → `supabase/migrations/*.sql`（ファイル名順）→ 任意で `seed.sql` を適用した PostgreSQL を1テストごとに作る。
マイグレーションが素の PostgreSQL に通ること自体が検証のひとつになっている。

### 本物の Supabase との差（ここで検証できないこと）

`../pglite/bootstrap.sql` は Supabase に最初からあるものを最小限だけ再現したスタブ。次は**この層では確認できない**。

- **PostgREST の公開範囲**：`anon` が実際に HTTP 経由で何を読めるか。`auto_expose_new_tables` の効果も含む
- **本物の `realtime.send`**：ここでは「配信内容を記録するだけ」のスタブ。実際に配信されるか、Realtime Authorization が通るかは未検証
- **Supabase の既定権限**：本物のプロジェクトが初期状態で持つロール設定・既定権限
- **PostgreSQL のバージョン差**：PGlite は PostgreSQL 19、Supabase は 15/17 系
- **pg_cron の登録**：`purge_expired_private_notes` のスケジュール登録（PGlite では拡張が無いため NOTICE を出してスキップする）
- **pgcrypto**：`@electric-sql/pglite/contrib/pgcrypto` で PGlite でも使える（ステップCで PIN系をこの層でもテストする）。本番 Supabase にも標準で入っている

したがって、ここが緑でも**本番で動く保証にはならない**。Docker のある環境（CI の `database` ジョブ）で本番相当層を通すこと。

## 本番相当層（pgTAP）

```bash
supabase start            # Docker が必要
supabase db reset         # migrations + seed.sql を適用
supabase test db          # security_test.sql を実行
```

CI（`.github/workflows/ci.yml` の `database` ジョブ）がこれを必須ゲートにしている。
ローカルに Docker / Podman が無い場合、フェーズ2の完了条件はこのジョブが緑になるまで確認できない。

## テストを足すとき

- 新しいマイグレーションを足したら、まず高速層にアサーションを足す（1テスト約0.2秒）
- 権限・公開範囲に関わる変更は pgTAP 側にも足す。`select plan(n)` の `n` を実際の件数に合わせること
- `select (f()).*` は関数を列ごとに評価してしまう。RPC を呼ぶときは `select * from f()` を使う
