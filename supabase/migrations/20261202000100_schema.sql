-- 設計書 12.1 / 12.3：テーブルと制約
--
-- 12.3 の DDL（原案）をもとに、値や意味は変えずに次を補強している。
--   * 大会をまたいだ参照を DB で防ぐ複合外部キー（例：別大会の team を matches に入れられない）
--   * 公開スラッグの長さ（設計書 14「8文字以上のランダム英数字」）
--   * 外部キー・検索条件の索引
--   * updated_at の自動更新
-- pgcrypto には依存しない（gen_random_uuid は PostgreSQL 本体の関数）。
-- PIN・トークンのハッシュ化は Server Action 側の責務で、ここは値を保存するだけ。

create type tournament_status as enum (
  'draft', 'entry_open', 'drawing', 'group_stage', 'knockout', 'finished'
);
create type match_status as enum (
  'pending', 'called', 'in_progress', 'completed', 'walkover', 'cancelled'
);

-- ---------------------------------------------------------------- 内部用スキーマ

-- ヘルパー関数の置き場。anon には USAGE を与えないため、ここに関数を足しても
-- 匿名ユーザーから到達できない。PostgreSQL は新規関数の EXECUTE を既定で PUBLIC に
-- 与えるので、既定権限の取り消し（20261202000200）と合わせた二重の防御にしている。
-- PostgREST から呼ぶ RPC だけを public に置く。
create schema app;

-- ---------------------------------------------------------------- 共通

create function app.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- ---------------------------------------------------------------- 店舗

create table stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table store_members (
  store_id uuid references stores on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  primary key (store_id, user_id)
);

create index store_members_user_idx on store_members (user_id);

-- ---------------------------------------------------------------- 大会

create table tournaments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references stores on delete cascade,
  name text not null,
  event_date date not null,
  start_time time,
  notice text,
  public_slug text not null unique check (char_length(public_slug) >= 8),
  status tournament_status not null default 'draft',
  team_size smallint not null default 2 check (team_size in (1, 2)),
  entry_mode text not null check (entry_mode in ('self_entry', 'admin_entry')),
  entry_deadline timestamptz,
  entry_capacity int check (entry_capacity is null or entry_capacity > 0),
  input_permission text not null default 'own_team'
    check (input_permission in ('own_team', 'anyone_with_pin', 'admin_only')),
  pin_hash text not null,
  screen_token text not null,
  settings jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tournaments_store_idx on tournaments (store_id);
create index tournaments_status_idx on tournaments (status);

create trigger tournaments_touch before update on tournaments
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------- チームと選手

create table teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  entry_no int not null,
  name text,
  rating numeric,
  checked_in boolean not null default false,
  withdrawn_at timestamptz,
  edit_token_hash text,
  private_note text,
  created_at timestamptz not null default now(),
  unique (tournament_id, entry_no),
  -- 複合外部キーの参照先（大会をまたいだ参照を防ぐ）
  unique (tournament_id, id)
);

create index teams_tournament_idx on teams (tournament_id);

create table players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams on delete cascade,
  position smallint not null check (position in (1, 2)),
  name text not null,
  unique (team_id, position)
);

-- ---------------------------------------------------------------- ステージ・グループ

create table stages (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  kind text not null check (kind in ('round_robin', 'single_elimination')),
  seq smallint not null,
  match_format jsonb not null,
  config jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'active', 'finalized')),
  finalized_at timestamptz,
  standings_snapshot jsonb,
  unique (tournament_id, seq),
  unique (tournament_id, id)
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references stages on delete cascade,
  name text not null,
  seq smallint not null,
  matches_per_team smallint not null check (matches_per_team >= 1),
  board_ids uuid[],
  pair_seed bigint not null,
  unique (stage_id, seq),
  unique (stage_id, id)
);

create table group_teams (
  group_id uuid not null references groups on delete cascade,
  stage_id uuid not null references stages on delete cascade,
  team_id uuid not null references teams on delete cascade,
  seat smallint not null,
  primary key (group_id, team_id),
  -- 1チームは1ステージで1グループのみ
  unique (stage_id, team_id),
  unique (group_id, seat),
  -- group が同じ stage に属することを保証する
  foreign key (stage_id, group_id) references groups (stage_id, id) on delete cascade
);

create index group_teams_team_idx on group_teams (team_id);

-- group_teams には tournament_id 列が無いため、stage と team の大会一致はトリガーで守る
create function app.assert_group_team_tournament() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_stage_tournament uuid;
  v_team_tournament uuid;
begin
  select tournament_id into v_stage_tournament from public.stages where id = new.stage_id;
  select tournament_id into v_team_tournament from public.teams where id = new.team_id;
  if v_stage_tournament is distinct from v_team_tournament then
    raise exception 'CROSS_TOURNAMENT_REFERENCE'
      using errcode = 'P0001',
            detail = format('stage=%s team=%s', new.stage_id, new.team_id);
  end if;
  return new;
end
$$;

create trigger group_teams_same_tournament
  before insert or update on group_teams
  for each row execute function app.assert_group_team_tournament();

-- ---------------------------------------------------------------- ボード

create table boards (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  name text not null,
  seq smallint not null,
  active boolean not null default true,
  unique (tournament_id, seq),
  unique (tournament_id, id)
);

-- ---------------------------------------------------------------- 試合

create table matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  stage_id uuid not null references stages on delete cascade,
  group_id uuid references groups on delete cascade,
  round_no smallint not null,
  seq_no int not null,
  bracket_pos int,
  team_a_id uuid references teams,
  team_b_id uuid references teams,
  legs_a smallint check (legs_a is null or legs_a >= 0),
  legs_b smallint check (legs_b is null or legs_b >= 0),
  winner_team_id uuid references teams,
  status match_status not null default 'pending',
  board_id uuid references boards,
  called_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  next_match_id uuid references matches,
  next_slot char(1) check (next_slot in ('a', 'b')),
  loser_next_match_id uuid references matches,
  loser_next_slot char(1) check (loser_next_slot in ('a', 'b')),
  is_bye boolean not null default false,
  is_playoff boolean not null default false,
  version int not null default 0,
  updated_at timestamptz not null default now(),
  unique (tournament_id, seq_no),
  unique (tournament_id, id),
  -- 自己対戦の禁止
  check (team_a_id is null or team_b_id is null or team_a_id <> team_b_id),
  -- 次の試合と枠は必ず対で持つ
  check ((next_match_id is null) = (next_slot is null)),
  check ((loser_next_match_id is null) = (loser_next_slot is null)),
  check (next_match_id is null or next_match_id <> id),
  check (loser_next_match_id is null or loser_next_match_id <> id),
  -- 勝者は対戦した2チームのどちらか
  check (winner_team_id is null or winner_team_id in (team_a_id, team_b_id)),
  -- 大会をまたいだ参照を防ぐ
  foreign key (tournament_id, stage_id) references stages (tournament_id, id) on delete cascade,
  foreign key (stage_id, group_id) references groups (stage_id, id) on delete cascade,
  foreign key (tournament_id, team_a_id) references teams (tournament_id, id),
  foreign key (tournament_id, team_b_id) references teams (tournament_id, id),
  foreign key (tournament_id, winner_team_id) references teams (tournament_id, id),
  foreign key (tournament_id, board_id) references boards (tournament_id, id),
  foreign key (tournament_id, next_match_id) references matches (tournament_id, id),
  foreign key (tournament_id, loser_next_match_id) references matches (tournament_id, id)
);

-- 予選の同一ペアは1試合まで（順位決定戦は除く）
create unique index matches_rr_pair_uniq on matches
  (group_id, least(team_a_id, team_b_id), greatest(team_a_id, team_b_id))
  where group_id is not null and is_playoff = false;

create index matches_tournament_seq_idx on matches (tournament_id, seq_no);
create index matches_group_idx on matches (group_id);
create index matches_stage_idx on matches (stage_id);
create index matches_status_idx on matches (tournament_id, status);
create index matches_board_idx on matches (board_id) where board_id is not null;
create index matches_team_a_idx on matches (team_a_id);
create index matches_team_b_idx on matches (team_b_id);
create index matches_next_idx on matches (next_match_id) where next_match_id is not null;

create trigger matches_touch before update on matches
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------- 順位の手動決定と操作ログ

-- 同じ group に複数行が残り得る（やり直しの履歴）。採用するのは created_at が最新の行。
create table rank_overrides (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  ordered_team_ids uuid[] not null check (array_length(ordered_team_ids, 1) >= 2),
  method text not null check (method in ('lottery', 'manual', 'playoff')),
  basis_hash text not null,
  decided_by uuid references auth.users,
  created_at timestamptz not null default now()
);

create index rank_overrides_group_idx on rank_overrides (group_id, created_at desc);

-- match_id が not null なので、記録するのは試合単位の操作だけ。
-- 抽選・手動決定の記録先は rank_overrides（decided_by / created_at）。
create table result_logs (
  id bigint generated always as identity primary key,
  match_id uuid not null references matches on delete cascade,
  action text not null
    check (action in ('submit', 'correct', 'cancel', 'call', 'uncall', 'start', 'walkover')),
  actor_type text not null check (actor_type in ('staff', 'player', 'system')),
  actor_ref text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index result_logs_match_idx on result_logs (match_id, created_at desc);
