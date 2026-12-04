-- 設計書 12.5 / 13.4：公開ビュー
--
-- anon は元テーブルの権限を持たないため、読み取りはこのビュー経由だけになる。
-- security_invoker = false（ビュー所有者の権限で元テーブルを読む）を明示する。
-- したがってビュー自身の WHERE が唯一のフィルタであり、各ビューに必ず公開判定を入れる。
--
-- 公開範囲（12.2 と F-305「確定前は参加者に非公開」に合わせた決定）
--   * public_tournaments : draft 以外（大会名・状態・お知らせを出すため）
--   * それ以外の競技データ: group_stage / knockout / finished のみ
--     → entry_open・drawing の間は参加者名も組み合わせの下書きも外から取得できない
--
-- 列は allowlist で書く（select * にしない）。元テーブルに列を足したときに勝手に公開されないため。
-- 非公開列: tournaments.pin_hash / screen_token、teams.private_note / edit_token_hash、
--           rank_overrides.decided_by / basis_hash

create view public_tournaments with (security_invoker = false) as
select
  t.id,
  t.store_id,
  t.name,
  t.event_date,
  t.start_time,
  t.notice,
  t.public_slug,
  t.status,
  t.team_size,
  t.entry_mode,
  t.entry_deadline,
  t.entry_capacity,
  t.input_permission,
  t.settings,
  t.created_at,
  t.updated_at
from tournaments t
where t.status <> 'draft';

create view public_teams with (security_invoker = false) as
select
  tm.id,
  tm.tournament_id,
  tm.entry_no,
  tm.name,
  tm.rating,
  tm.checked_in,
  tm.withdrawn_at,
  tm.created_at
from teams tm
join tournaments t on t.id = tm.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create view public_players with (security_invoker = false) as
select
  p.id,
  p.team_id,
  p.position,
  p.name
from players p
join teams tm on tm.id = p.team_id
join tournaments t on t.id = tm.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create view public_stages with (security_invoker = false) as
select
  s.id,
  s.tournament_id,
  s.kind,
  s.seq,
  s.match_format,
  s.config,
  s.status,
  s.finalized_at,
  s.standings_snapshot
from stages s
join tournaments t on t.id = s.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create view public_groups with (security_invoker = false) as
select
  g.id,
  g.stage_id,
  g.name,
  g.seq,
  g.matches_per_team,
  g.board_ids,
  g.pair_seed
from groups g
join stages s on s.id = g.stage_id
join tournaments t on t.id = s.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create view public_group_teams with (security_invoker = false) as
select
  gt.group_id,
  gt.stage_id,
  gt.team_id,
  gt.seat
from group_teams gt
join stages s on s.id = gt.stage_id
join tournaments t on t.id = s.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create view public_boards with (security_invoker = false) as
select
  b.id,
  b.tournament_id,
  b.name,
  b.seq,
  b.active
from boards b
join tournaments t on t.id = b.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create view public_matches with (security_invoker = false) as
select
  m.id,
  m.tournament_id,
  m.stage_id,
  m.group_id,
  m.round_no,
  m.seq_no,
  m.bracket_pos,
  m.team_a_id,
  m.team_b_id,
  m.legs_a,
  m.legs_b,
  m.winner_team_id,
  m.status,
  m.board_id,
  m.called_at,
  m.started_at,
  m.completed_at,
  m.next_match_id,
  m.next_slot,
  m.loser_next_match_id,
  m.loser_next_slot,
  m.is_bye,
  m.is_playoff,
  m.version,
  m.updated_at
from matches m
join tournaments t on t.id = m.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

create view public_rank_overrides with (security_invoker = false) as
select
  ro.id,
  ro.group_id,
  ro.ordered_team_ids,
  ro.method,
  ro.created_at
from rank_overrides ro
join groups g on g.id = ro.group_id
join stages s on s.id = g.stage_id
join tournaments t on t.id = s.tournament_id
where t.status in ('group_stage', 'knockout', 'finished');

grant select on
  public_tournaments, public_teams, public_players, public_stages, public_groups,
  public_group_teams, public_boards, public_matches, public_rank_overrides
to anon, authenticated;
