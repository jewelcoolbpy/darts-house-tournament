-- 設計書 12.5：RLS と権限
--
-- 方針（default deny）
--   * anon  : 元テーブルには一切の権限もポリシーも与えない。読めるのは public_* ビューだけ
--   * authenticated（店舗スタッフ）: 自店舗の行だけ SELECT できる。書き込み権限は持たない
--   * service_role: Server Actions が使う。RLS を回避して RPC 経由で書き込む
--
-- RLS ポリシーは権限付与の代わりにはならない（GRANT が無ければ SELECT 自体ができない）。
-- そのため「必要な GRANT を明示」＋「行の絞り込みはポリシー」の二段で組む。
--
-- 所属判定でポリシー内から store_members を直接参照すると自己再帰になるため、
-- security definer のヘルパー関数に閉じ込める（関数内では RLS を通らない）。

-- ---------------------------------------------------------------- スキーマの権限

-- app スキーマは anon に見せない。既定権限の設定と合わせた二重の防御で、
-- 「将来ヘルパーを足しても漏れない」状態にする。
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------- 既定権限を閉じる

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;

-- 以後このスキーマに作られるテーブル・ビュー・関数も既定では露出させない
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- 関数の「PUBLIC への既定 EXECUTE」はスキーマを限定しない形でないと取り消せない
-- （`in schema public` を付けた REVOKE では効かない。実測で確認済み）。
-- これが無いと、今後 public に関数を足したときに anon から実行できてしまう。
alter default privileges revoke execute on functions from public;

-- ---------------------------------------------------------------- 所属判定ヘルパー

create function app.is_store_member(p_store_id uuid) returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.store_members sm
    where sm.store_id = p_store_id and sm.user_id = auth.uid()
  )
$$;

create function app.can_access_tournament(p_tournament_id uuid) returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.tournaments t
    join public.store_members sm on sm.store_id = t.store_id
    where t.id = p_tournament_id and sm.user_id = auth.uid()
  )
$$;

create function app.can_access_stage(p_stage_id uuid) returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.stages s
    join public.tournaments t on t.id = s.tournament_id
    join public.store_members sm on sm.store_id = t.store_id
    where s.id = p_stage_id and sm.user_id = auth.uid()
  )
$$;

create function app.can_access_group(p_group_id uuid) returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.groups g
    join public.stages s on s.id = g.stage_id
    join public.tournaments t on t.id = s.tournament_id
    join public.store_members sm on sm.store_id = t.store_id
    where g.id = p_group_id and sm.user_id = auth.uid()
  )
$$;

create function app.can_access_team(p_team_id uuid) returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.teams tm
    join public.tournaments t on t.id = tm.tournament_id
    join public.store_members sm on sm.store_id = t.store_id
    where tm.id = p_team_id and sm.user_id = auth.uid()
  )
$$;

create function app.can_access_match(p_match_id uuid) returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.matches m
    join public.tournaments t on t.id = m.tournament_id
    join public.store_members sm on sm.store_id = t.store_id
    where m.id = p_match_id and sm.user_id = auth.uid()
  )
$$;

-- ---------------------------------------------------------------- RLS 有効化

alter table stores enable row level security;
alter table store_members enable row level security;
alter table tournaments enable row level security;
alter table teams enable row level security;
alter table players enable row level security;
alter table stages enable row level security;
alter table groups enable row level security;
alter table group_teams enable row level security;
alter table boards enable row level security;
alter table matches enable row level security;
alter table rank_overrides enable row level security;
alter table result_logs enable row level security;

-- ---------------------------------------------------------------- スタッフの読み取り

grant select on
  stores, store_members, tournaments, teams, players, stages,
  groups, group_teams, boards, matches, rank_overrides, result_logs
to authenticated;

create policy staff_select on stores
  for select to authenticated using (app.is_store_member(id));

create policy staff_select on store_members
  for select to authenticated using (app.is_store_member(store_id));

create policy staff_select on tournaments
  for select to authenticated using (app.is_store_member(store_id));

create policy staff_select on teams
  for select to authenticated using (app.can_access_tournament(tournament_id));

create policy staff_select on players
  for select to authenticated using (app.can_access_team(team_id));

create policy staff_select on stages
  for select to authenticated using (app.can_access_tournament(tournament_id));

create policy staff_select on groups
  for select to authenticated using (app.can_access_stage(stage_id));

create policy staff_select on group_teams
  for select to authenticated using (app.can_access_stage(stage_id));

create policy staff_select on boards
  for select to authenticated using (app.can_access_tournament(tournament_id));

create policy staff_select on matches
  for select to authenticated using (app.can_access_tournament(tournament_id));

create policy staff_select on rank_overrides
  for select to authenticated using (app.can_access_group(group_id));

create policy staff_select on result_logs
  for select to authenticated using (app.can_access_match(match_id));

-- anon にはポリシーを作らない（public_* ビュー経由だけ）。
-- INSERT / UPDATE / DELETE のポリシーは誰にも作らない。書き込みは security definer の RPC だけ。

-- ---------------------------------------------------------------- ヘルパーの実行権限

revoke all on function app.is_store_member(uuid) from public, anon, authenticated;
revoke all on function app.can_access_tournament(uuid) from public, anon, authenticated;
revoke all on function app.can_access_stage(uuid) from public, anon, authenticated;
revoke all on function app.can_access_group(uuid) from public, anon, authenticated;
revoke all on function app.can_access_team(uuid) from public, anon, authenticated;
revoke all on function app.can_access_match(uuid) from public, anon, authenticated;
revoke all on function app.touch_updated_at() from public, anon, authenticated;
revoke all on function app.assert_group_team_tournament() from public, anon, authenticated;

-- ポリシー内で評価されるため authenticated に EXECUTE が必要
grant execute on function app.is_store_member(uuid) to authenticated;
grant execute on function app.can_access_tournament(uuid) to authenticated;
grant execute on function app.can_access_stage(uuid) to authenticated;
grant execute on function app.can_access_group(uuid) to authenticated;
grant execute on function app.can_access_team(uuid) to authenticated;
grant execute on function app.can_access_match(uuid) to authenticated;
