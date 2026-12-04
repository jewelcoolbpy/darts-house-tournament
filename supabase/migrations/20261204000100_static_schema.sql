-- ステップC：静的ホスティング（GitHub Pages）化に伴うスキーマ追加・正規化・整合性強化。
-- 既存マイグレーション（20261202*）は編集せず、ここで追加・ALTER する（CLAUDE.md）。
--
-- 内容
--   1) pgcrypto を extensions スキーマに（PIN照合・トークン生成）
--   2) 参加者トークン／PINレート制限のテーブル（設計書 3.2 / 12.3 / 14）
--   3) 配列 board_ids / ordered_team_ids を中間表に正規化（孤児UUID防止。レビュー指摘）
--   4) matches の整合制約を強化（勝者・大会内参照。フェーズ2レビュー medium 1・2）

-- ---------------------------------------------------------------- 1) pgcrypto

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
-- search_path='' の関数から呼ぶため、extensions の USAGE を付ける（関数の所有者＝postgres 経由で解決）
grant usage on schema extensions to postgres;

-- ---------------------------------------------------------------- 2) 参加者トークン・レート制限

create table participant_sessions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  team_id uuid,                                  -- 選んだチーム（未選択なら null）
  token_hash text not null,                      -- digest(token,'sha256') の hex。平文は保存しない
  expires_at timestamptz not null,               -- 大会当日中（event_date 翌日 05:00 JST）
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (tournament_id, token_hash),
  -- チームは同じ大会のものに限る（レビュー指摘：大会またぎ防止）
  foreign key (tournament_id, team_id) references teams (tournament_id, id) on delete set null
);
create index participant_sessions_lookup on participant_sessions (tournament_id, token_hash);

-- 端末別レート制限（同一 client_id で5回/10分ロック）
create table pin_attempts (
  tournament_id uuid not null references tournaments on delete cascade,
  client_id text not null,
  failed_count int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (tournament_id, client_id),
  check (char_length(client_id) between 8 and 64)
);

-- 大会別の補助レート制限（client_id を変えても大会単位で数える）
create table pin_attempts_tournament (
  tournament_id uuid primary key references tournaments on delete cascade,
  window_started_at timestamptz not null default now(),
  failed_count int not null default 0,
  locked_until timestamptz
);

-- ---------------------------------------------------------------- 3) 配列の正規化

-- グループ専用ボード（groups.board_ids の代替）
create table group_boards (
  group_id uuid not null references groups on delete cascade,
  board_id uuid not null references boards on delete cascade,
  tournament_id uuid not null references tournaments on delete cascade,
  primary key (group_id, board_id),
  foreign key (tournament_id, board_id) references boards (tournament_id, id) on delete cascade
);
create index group_boards_board_idx on group_boards (board_id);

-- 順位手動決定の順序（rank_overrides.ordered_team_ids の代替。position 付き）
create table rank_override_items (
  rank_override_id uuid not null references rank_overrides on delete cascade,
  position smallint not null,
  team_id uuid not null references teams on delete cascade,
  primary key (rank_override_id, team_id),
  unique (rank_override_id, position)
);

-- 公開ビューを中間表から配列を組み立てる形に差し替えてから、元の配列列を落とす
-- （ビューが列に依存しているため、先にビューを作り替える。列名・型・順序は不変）
create or replace view public_groups with (security_invoker = false) as
select
  g.id,
  g.stage_id,
  g.name,
  g.seq,
  g.matches_per_team,
  (select array_agg(gb.board_id) from group_boards gb where gb.group_id = g.id) as board_ids,
  g.pair_seed
from groups g
join stages s on s.id = g.stage_id
join tournaments t on t.id = s.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create or replace view public_rank_overrides with (security_invoker = false) as
select
  ro.id,
  ro.group_id,
  (select array_agg(ri.team_id order by ri.position)
     from rank_override_items ri where ri.rank_override_id = ro.id) as ordered_team_ids,
  ro.method,
  ro.created_at
from rank_overrides ro
join groups g on g.id = ro.group_id
join stages s on s.id = g.stage_id
join tournaments t on t.id = s.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

alter table groups drop column board_ids;
alter table rank_overrides drop column ordered_team_ids;

-- ---------------------------------------------------------------- 4) matches 整合制約の強化

-- medium 1: 片側 null のとき不正な勝者を保存できる穴を塞ぐ（厳密な勝者チェックを追加）
alter table matches add constraint matches_winner_valid check (
  winner_team_id is null
  or (team_a_id is not null and winner_team_id = team_a_id)
  or (team_b_id is not null and winner_team_id = team_b_id)
);

-- medium 2: 予選試合の team は同じグループの所属に限る（MATCH SIMPLE：group_id か team が null なら不問）
alter table matches add constraint matches_team_a_in_group
  foreign key (group_id, team_a_id) references group_teams (group_id, team_id);
alter table matches add constraint matches_team_b_in_group
  foreign key (group_id, team_b_id) references group_teams (group_id, team_id);

-- medium 2: 勝ち上がり先は同じステージの試合に限る
alter table matches add constraint matches_stage_id_uniq unique (tournament_id, stage_id, id);
alter table matches add constraint matches_next_same_stage
  foreign key (tournament_id, stage_id, next_match_id)
  references matches (tournament_id, stage_id, id);
alter table matches add constraint matches_loser_next_same_stage
  foreign key (tournament_id, stage_id, loser_next_match_id)
  references matches (tournament_id, stage_id, id);

-- ---------------------------------------------------------------- RLS（新テーブル）

alter table participant_sessions enable row level security;
alter table pin_attempts enable row level security;
alter table pin_attempts_tournament enable row level security;
alter table group_boards enable row level security;
alter table rank_override_items enable row level security;

-- anon/authenticated には元テーブルの権限・ポリシーを与えない（既定の revoke を踏襲）。
-- participant_sessions / pin_attempts* は RPC（SECURITY DEFINER）からのみ触る。
-- スタッフ画面が必要とする group_boards / rank_override_items は SELECT のみ許可する。
grant select on group_boards, rank_override_items to authenticated;

create policy staff_select on group_boards
  for select to authenticated using (app.can_access_group(group_id));

create policy staff_select on rank_override_items
  for select to authenticated using (
    exists (
      select 1 from rank_overrides ro
      where ro.id = rank_override_id and app.can_access_group(ro.group_id)
    )
  );
