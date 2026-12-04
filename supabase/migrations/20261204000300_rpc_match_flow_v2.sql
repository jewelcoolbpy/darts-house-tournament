-- ステップC：書き込みRPCを静的ホスティング用に作り直す（設計書 12.5 / 13）。
--
-- 旧版（20261202000500）は p_actor_type / p_actor_ref を信用した引数で受け取り service_role 専用だった。
-- 静的化後はブラウザが anon key で直接呼ぶため、actor は引数ではなく「auth.uid の店舗所属」または
-- 「参加者トークン」から関数内で確定する。既存の app.* ヘルパー（place_in_next 等）は不変で再利用する。
--
-- エラーは例外（raise）で返す＝書き込みは失敗時にロールバックするのが正しい（CONFLICT/LOCKED 等）。
-- 成功時のみ jsonb の {ok:true,data} を返す。ブラウザ側は Postgres エラーコードを {ok:false,code} に写像する。
-- CREATE OR REPLACE では引数・戻り値を変えられないため、旧シグネチャを明示 DROP してから作る。

-- ---------------------------------------------------------------- 旧RPCの撤去

drop function if exists call_match(uuid, uuid, int, text, text);
drop function if exists uncall_match(uuid, int, text, text);
drop function if exists start_match(uuid, int, text, text);
drop function if exists submit_match_result(uuid, int, int, int, text, text);
drop function if exists correct_result(uuid, int, int, int, text);
drop function if exists cancel_result(uuid, int, text);
drop function if exists withdraw_team(uuid, text, text);

-- ---------------------------------------------------------------- 認可ヘルパー

-- スタッフ（auth.uid が大会の店舗に所属）を要求。所属なら uid を返し、無ければ FORBIDDEN
create function app.require_staff(p_tournament_id uuid) returns uuid
language plpgsql
security definer
stable
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not app.can_access_tournament(p_tournament_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001', detail = 'staff required';
  end if;
  return v_uid;
end
$$;

-- 試合の操作者を確定する。スタッフを優先し、無ければ参加者トークンを見る（設計書 12.5）。
-- 戻り: actor_type（'staff'|'player'）, actor_ref（uid または team_id/session）
create function app.resolve_match_actor(p_match public.matches, p_token text)
returns table (actor_type text, actor_ref text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_perm text;
  v_team uuid;
  v_session uuid;
begin
  -- スタッフ優先
  if v_uid is not null and app.can_access_tournament(p_match.tournament_id) then
    actor_type := 'staff';
    actor_ref := v_uid::text;
    return next;
    return;
  end if;

  -- 参加者トークン
  if p_token is null then
    raise exception 'FORBIDDEN' using errcode = 'P0001', detail = 'no credential';
  end if;
  select vp.session_id, vp.team_id into v_session, v_team
  from app.verify_participant(p_match.tournament_id, p_token) vp;

  select input_permission into v_perm from public.tournaments where id = p_match.tournament_id;
  if v_perm = 'admin_only' then
    raise exception 'FORBIDDEN' using errcode = 'P0001', detail = 'admin only';
  elsif v_perm = 'own_team' then
    if v_team is null or v_team not in (p_match.team_a_id, p_match.team_b_id) then
      raise exception 'FORBIDDEN' using errcode = 'P0001', detail = 'not your match';
    end if;
  end if;
  -- anyone_with_pin はそのまま可
  actor_type := 'player';
  actor_ref := coalesce(v_team::text, 'session:' || v_session::text);
  return next;
end
$$;

-- ---------------------------------------------------------------- 呼び出し・開始（スタッフ）

create function call_match(p_match_id uuid, p_board_id uuid, p_expected_version int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare m public.matches; v_before jsonb; v_board public.boards; v_busy int; v_uid uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  v_uid := app.require_staff(m.tournament_id);
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status <> 'pending' then perform app.fail('INVALID_TRANSITION', m.status::text); end if;
  if m.team_a_id is null or m.team_b_id is null then perform app.fail('INVALID_TRANSITION', 'teams undecided'); end if;

  select * into v_board from public.boards where id = p_board_id for update;
  if not found or v_board.tournament_id <> m.tournament_id then perform app.fail('BOARD_UNAVAILABLE'); end if;
  if not v_board.active then perform app.fail('BOARD_UNAVAILABLE', 'inactive'); end if;

  perform 1 from public.teams where id in (m.team_a_id, m.team_b_id) order by id for update;

  select count(*) into v_busy from public.matches
  where board_id = p_board_id and status in ('called', 'in_progress') and id <> m.id;
  if v_busy > 0 then perform app.fail('BOARD_BUSY'); end if;

  select count(*) into v_busy from public.matches
  where tournament_id = m.tournament_id and status in ('called', 'in_progress') and id <> m.id
    and (team_a_id in (m.team_a_id, m.team_b_id) or team_b_id in (m.team_a_id, m.team_b_id));
  if v_busy > 0 then perform app.fail('TEAM_BUSY'); end if;

  v_before := app.match_snapshot(m);
  update public.matches set status = 'called', board_id = p_board_id, called_at = now(), version = version + 1
  where id = p_match_id returning * into m;
  perform app.log_match(p_match_id, 'call', 'staff', v_uid::text, v_before, app.match_snapshot(m));
  return jsonb_build_object('ok', true, 'data', to_jsonb(m));
end
$$;

create function uncall_match(p_match_id uuid, p_expected_version int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare m public.matches; v_before jsonb; v_uid uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  v_uid := app.require_staff(m.tournament_id);
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status <> 'called' then perform app.fail('INVALID_TRANSITION', m.status::text); end if;

  v_before := app.match_snapshot(m);
  update public.matches set status = 'pending', board_id = null, called_at = null, version = version + 1
  where id = p_match_id returning * into m;
  perform app.log_match(p_match_id, 'uncall', 'staff', v_uid::text, v_before, app.match_snapshot(m));
  return jsonb_build_object('ok', true, 'data', to_jsonb(m));
end
$$;

-- 試合開始（参加者またはスタッフ）
create function start_match(p_match_id uuid, p_expected_version int, p_participant_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare m public.matches; v_before jsonb; v_actor_type text; v_actor_ref text;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  select a.actor_type, a.actor_ref into v_actor_type, v_actor_ref
  from app.resolve_match_actor(m, p_participant_token) a;
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status <> 'called' then perform app.fail('INVALID_TRANSITION', m.status::text); end if;

  v_before := app.match_snapshot(m);
  update public.matches set status = 'in_progress', started_at = now(), version = version + 1
  where id = p_match_id returning * into m;
  perform app.log_match(p_match_id, 'start', v_actor_type, v_actor_ref, v_before, app.match_snapshot(m));
  return jsonb_build_object('ok', true, 'data', to_jsonb(m));
end
$$;

-- ---------------------------------------------------------------- 結果確定（参加者またはスタッフ）

create function submit_match_result(
  p_match_id uuid, p_legs_a int, p_legs_b int, p_expected_version int,
  p_participant_token text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches; v_before jsonb; v_format jsonb; v_winner uuid; v_loser uuid;
  v_actor_type text; v_actor_ref text;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  select a.actor_type, a.actor_ref into v_actor_type, v_actor_ref
  from app.resolve_match_actor(m, p_participant_token) a;

  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status in ('completed', 'walkover') and v_actor_type <> 'staff' then
    perform app.fail('CONFLICT', 'already submitted');
  end if;
  if m.status = 'cancelled' then perform app.fail('INVALID_TRANSITION', 'cancelled'); end if;
  if m.team_a_id is null or m.team_b_id is null then perform app.fail('INVALID_TRANSITION', 'teams undecided'); end if;

  select match_format into v_format from public.stages where id = m.stage_id;
  if not app.score_is_valid(v_format, p_legs_a, p_legs_b) then
    perform app.fail('INVALID_SCORE', format('%s-%s', p_legs_a, p_legs_b));
  end if;

  if p_legs_a > p_legs_b then v_winner := m.team_a_id; v_loser := m.team_b_id;
  elsif p_legs_a < p_legs_b then v_winner := m.team_b_id; v_loser := m.team_a_id;
  else v_winner := null; v_loser := null; end if;
  if v_winner is null and (m.next_match_id is not null or m.loser_next_match_id is not null) then
    perform app.fail('INVALID_SCORE', 'draw in knockout');
  end if;

  v_before := app.match_snapshot(m);
  update public.matches
  set legs_a = p_legs_a, legs_b = p_legs_b, winner_team_id = v_winner,
      status = 'completed', completed_at = now(), board_id = null, version = version + 1
  where id = p_match_id returning * into m;

  perform app.place_in_next(m.next_match_id, m.next_slot, v_winner);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, v_loser);
  perform app.resolve_withdrawn_match(m.next_match_id, v_actor_ref);
  perform app.resolve_withdrawn_match(m.loser_next_match_id, v_actor_ref);

  perform app.log_match(p_match_id, 'submit', v_actor_type, v_actor_ref, v_before, app.match_snapshot(m));
  perform app.sync_tournament_completion(m.tournament_id, m.stage_id);
  return jsonb_build_object('ok', true, 'data', to_jsonb(m));
end
$$;

-- ---------------------------------------------------------------- 修正・取消（スタッフ）

create function correct_result(p_match_id uuid, p_legs_a int, p_legs_b int, p_expected_version int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare m public.matches; v_before jsonb; v_format jsonb; v_winner uuid; v_loser uuid; v_uid uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  v_uid := app.require_staff(m.tournament_id);
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status not in ('completed', 'walkover') then perform app.fail('INVALID_TRANSITION', m.status::text); end if;

  select match_format into v_format from public.stages where id = m.stage_id;
  if not app.score_is_valid(v_format, p_legs_a, p_legs_b) then perform app.fail('INVALID_SCORE'); end if;

  if p_legs_a > p_legs_b then v_winner := m.team_a_id; v_loser := m.team_b_id;
  elsif p_legs_a < p_legs_b then v_winner := m.team_b_id; v_loser := m.team_a_id;
  else v_winner := null; v_loser := null; end if;
  if v_winner is null and (m.next_match_id is not null or m.loser_next_match_id is not null) then
    perform app.fail('INVALID_SCORE', 'draw in knockout');
  end if;

  v_before := app.match_snapshot(m);
  perform app.place_in_next(m.next_match_id, m.next_slot, null);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, null);

  update public.matches set legs_a = p_legs_a, legs_b = p_legs_b, winner_team_id = v_winner,
      status = 'completed', version = version + 1
  where id = p_match_id returning * into m;

  perform app.place_in_next(m.next_match_id, m.next_slot, v_winner);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, v_loser);
  perform app.resolve_withdrawn_match(m.next_match_id, v_uid::text);
  perform app.resolve_withdrawn_match(m.loser_next_match_id, v_uid::text);

  perform app.log_match(p_match_id, 'correct', 'staff', v_uid::text, v_before, app.match_snapshot(m));
  perform app.sync_tournament_completion(m.tournament_id, m.stage_id);
  return jsonb_build_object('ok', true, 'data', to_jsonb(m));
end
$$;

create function cancel_result(p_match_id uuid, p_expected_version int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare m public.matches; v_before jsonb; v_uid uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  v_uid := app.require_staff(m.tournament_id);
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status not in ('completed', 'walkover') then perform app.fail('INVALID_TRANSITION', m.status::text); end if;

  v_before := app.match_snapshot(m);
  perform app.place_in_next(m.next_match_id, m.next_slot, null);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, null);

  update public.matches
  set legs_a = null, legs_b = null, winner_team_id = null, status = 'pending',
      called_at = null, started_at = null, completed_at = null, board_id = null, version = version + 1
  where id = p_match_id returning * into m;

  perform app.log_match(p_match_id, 'cancel', 'staff', v_uid::text, v_before, app.match_snapshot(m));
  perform app.sync_tournament_completion(m.tournament_id, m.stage_id);
  return jsonb_build_object('ok', true, 'data', to_jsonb(m));
end
$$;

-- ---------------------------------------------------------------- 棄権（スタッフ）

create function withdraw_team(p_team_id uuid, p_policy text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams; m public.matches; v_before jsonb; v_format jsonb; v_target int;
  v_opponent uuid; v_uid uuid; v_affected jsonb := '[]'::jsonb;
begin
  if p_policy not in ('walkover_loss', 'void') then perform app.fail('INVALID_ARGUMENT', p_policy); end if;
  select * into v_team from public.teams where id = p_team_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  v_uid := app.require_staff(v_team.tournament_id);
  if v_team.withdrawn_at is not null then perform app.fail('CONFLICT', 'already withdrawn'); end if;

  update public.teams set withdrawn_at = now() where id = p_team_id;

  for m in
    select * from public.matches
    where tournament_id = v_team.tournament_id
      and (team_a_id = p_team_id or team_b_id = p_team_id)
      and status not in ('completed', 'walkover', 'cancelled')
    order by seq_no for update
  loop
    select * into m from public.matches where id = m.id for update;
    if m.status in ('completed', 'walkover', 'cancelled') then continue; end if;

    v_before := app.match_snapshot(m);
    v_opponent := case when m.team_a_id = p_team_id then m.team_b_id else m.team_a_id end;

    if p_policy = 'void' or v_opponent is null then
      update public.matches set status = 'cancelled', legs_a = null, legs_b = null,
        winner_team_id = null, board_id = null, version = version + 1
      where id = m.id returning * into m;
      perform app.place_in_next(m.next_match_id, m.next_slot, null);
      perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, null);
      perform app.log_match(m.id, 'cancel', 'staff', v_uid::text, v_before, app.match_snapshot(m));
    else
      select match_format into v_format from public.stages where id = m.stage_id;
      v_target := app.walkover_legs(v_format);
      update public.matches set status = 'walkover',
        legs_a = case when m.team_a_id = p_team_id then 0 else v_target end,
        legs_b = case when m.team_b_id = p_team_id then 0 else v_target end,
        winner_team_id = v_opponent, completed_at = now(), board_id = null, version = version + 1
      where id = m.id returning * into m;
      perform app.place_in_next(m.next_match_id, m.next_slot, v_opponent);
      perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, p_team_id);
      perform app.log_match(m.id, 'walkover', 'staff', v_uid::text, v_before, app.match_snapshot(m));
    end if;

    perform app.sync_tournament_completion(m.tournament_id, m.stage_id);
    perform app.resolve_withdrawn_match(m.next_match_id, v_uid::text);
    perform app.resolve_withdrawn_match(m.loser_next_match_id, v_uid::text);
    v_affected := v_affected || to_jsonb(m);
  end loop;

  return jsonb_build_object('ok', true, 'data', jsonb_build_object('matches', v_affected));
end
$$;

-- ---------------------------------------------------------------- 実行権限

revoke all on function app.require_staff(uuid) from public, anon, authenticated;
revoke all on function app.resolve_match_actor(public.matches, text) from public, anon, authenticated;

revoke all on function call_match(uuid, uuid, int) from public, anon, authenticated;
revoke all on function uncall_match(uuid, int) from public, anon, authenticated;
revoke all on function start_match(uuid, int, text) from public, anon, authenticated;
revoke all on function submit_match_result(uuid, int, int, int, text) from public, anon, authenticated;
revoke all on function correct_result(uuid, int, int, int) from public, anon, authenticated;
revoke all on function cancel_result(uuid, int) from public, anon, authenticated;
revoke all on function withdraw_team(uuid, text) from public, anon, authenticated;

-- スタッフ専用（authenticated）
grant execute on function call_match(uuid, uuid, int) to authenticated;
grant execute on function uncall_match(uuid, int) to authenticated;
grant execute on function correct_result(uuid, int, int, int) to authenticated;
grant execute on function cancel_result(uuid, int) to authenticated;
grant execute on function withdraw_team(uuid, text) to authenticated;

-- 参加者（anon）とスタッフ（authenticated）
grant execute on function start_match(uuid, int, text) to anon, authenticated;
grant execute on function submit_match_result(uuid, int, int, int, text) to anon, authenticated;
