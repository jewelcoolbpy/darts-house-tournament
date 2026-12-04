-- 設計書 13.1 / 13.2：試合の書き込み RPC
--
-- 書き込みはすべてこの security definer 関数経由（12.5）。Server Actions が service_role で呼ぶ。
-- エラーは message に 13.1 のコードを入れて raise する（CONFLICT / FORBIDDEN / LOCKED /
-- INVALID_SCORE / INVALID_TRANSITION / NOT_FOUND / BOARD_BUSY / BOARD_UNAVAILABLE / TEAM_BUSY）。
--
-- 不変条件（各関数の事前条件・更新集合・version）
-- ┌────────────────────┬──────────────────────────────┬────────────────────────────────┐
-- │ 関数               │ 許可する入り口の状態         │ 出口の状態と副作用              │
-- ├────────────────────┼──────────────────────────────┼────────────────────────────────┤
-- │ call_match         │ pending                      │ called / board_id・called_at   │
-- │ uncall_match       │ called                       │ pending / board_id=null        │
-- │ start_match        │ called                       │ in_progress / started_at       │
-- │ submit_match_result│ pending, called, in_progress │ completed / 勝者を次枠へ       │
-- │                    │ （completed はスタッフのみ） │ board_id=null（13.2 の解放）   │
-- │ correct_result     │ completed, walkover          │ completed（legs と勝者を差替） │
-- │ cancel_result      │ completed, walkover          │ pending（結果を消す）          │
-- │ withdraw_team      │ 未消化試合                   │ walkover または cancelled      │
-- └────────────────────┴──────────────────────────────┴────────────────────────────────┘
--
-- 共通ルール
--   * 対象試合を FOR UPDATE でロック → version 照合（不一致は CONFLICT）→ 更新 → version+1
--   * ロック順序は「対象試合 → next_match → loser_next_match」。準決勝2試合が同時に決勝を
--     触る場合も、各自が自分の行を先に取るため循環しない
--   * 次の試合が pending 以外のときに勝者を動かす操作は LOCKED で拒否（設計書 8.5）
--   * 試合単位の操作は必ず result_logs に before/after を残す（3.4）

-- ---------------------------------------------------------------- 共通ヘルパー

create function app.fail(p_code text, p_detail text default null) returns void
language plpgsql
immutable
as $$
begin
  raise exception '%', p_code using errcode = 'P0001', detail = coalesce(p_detail, '');
end
$$;

create function app.match_snapshot(p_match public.matches) returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'status', p_match.status,
    'legs_a', p_match.legs_a,
    'legs_b', p_match.legs_b,
    'team_a_id', p_match.team_a_id,
    'team_b_id', p_match.team_b_id,
    'winner_team_id', p_match.winner_team_id,
    'board_id', p_match.board_id,
    'version', p_match.version
  )
$$;

create function app.log_match(
  p_match_id uuid,
  p_action text,
  p_actor_type text,
  p_actor_ref text,
  p_before jsonb,
  p_after jsonb
) returns void
language sql
set search_path = ''
as $$
  insert into public.result_logs (match_id, action, actor_type, actor_ref, before, after)
  values (p_match_id, p_action, p_actor_type, p_actor_ref, p_before, p_after)
$$;

/*
  スコアの再確認（設計書 13.2「ここでも最低限を再確認」）。
  正は packages/domain の validateScore。ここは DB 側の最後の砦。
*/
create function app.score_is_valid(p_format jsonb, p_legs_a int, p_legs_b int) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_type text := p_format ->> 'type';
  v_legs int := (p_format ->> 'legs')::int;
  v_allow_draw boolean := coalesce((p_format ->> 'allowDraw')::boolean, false);
begin
  if p_legs_a is null or p_legs_b is null or p_legs_a < 0 or p_legs_b < 0 then
    return false;
  end if;

  if v_type = 'first_to' then
    if p_legs_a > v_legs or p_legs_b > v_legs then return false; end if;
    if p_legs_a = v_legs and p_legs_b = v_legs then return false; end if;
    return p_legs_a = v_legs or p_legs_b = v_legs;
  elsif v_type = 'fixed' then
    if p_legs_a + p_legs_b <> v_legs then return false; end if;
    if p_legs_a = p_legs_b and not v_allow_draw then return false; end if;
    return true;
  end if;

  return false;
end
$$;

/* 不戦敗のスコア（0-先取数）。設計書 F-806 */
create function app.walkover_legs(p_format jsonb) returns int
language sql
immutable
set search_path = ''
as $$
  select (p_format ->> 'legs')::int
$$;

/*
  勝者（または敗者）を次の試合の枠へ入れる。
  次の試合が pending 以外なら LOCKED（設計書 8.5）。p_team_id が null なら枠を空にする。
*/
create function app.place_in_next(
  p_next_match_id uuid,
  p_next_slot char(1),
  p_team_id uuid
) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_next public.matches;
begin
  if p_next_match_id is null then
    return;
  end if;

  select * into v_next from public.matches where id = p_next_match_id for update;
  if not found then
    perform app.fail('NOT_FOUND', 'next match missing');
  end if;
  if v_next.status <> 'pending' then
    perform app.fail('LOCKED', format('next match %s is %s', v_next.seq_no, v_next.status));
  end if;

  if p_next_slot = 'a' then
    update public.matches set team_a_id = p_team_id, version = version + 1 where id = p_next_match_id;
  else
    update public.matches set team_b_id = p_team_id, version = version + 1 where id = p_next_match_id;
  end if;
end
$$;

/*
  決勝ステージの必須試合がすべて終端状態になったら大会を完了にする（設計書 8.5 / 12.2）。
  next_match_id が null かどうかでは決勝と3位決定戦を区別できないため、ステージ全体を見る。
*/
create function app.sync_tournament_completion(p_tournament_id uuid, p_stage_id uuid) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_kind text;
  v_open int;
begin
  select kind into v_kind from public.stages where id = p_stage_id;
  if v_kind <> 'single_elimination' then
    return;
  end if;

  -- 最後の2試合（決勝と3位決定戦）が別トランザクションで同時に確定すると、
  -- 互いの未コミット行を pending と数えて大会が finished にならない。
  -- 決勝ステージの行をロックして判定を直列化する。
  perform 1 from public.stages
  where id = p_stage_id and tournament_id = p_tournament_id
  for update;

  select count(*) into v_open
  from public.matches m
  where m.stage_id = p_stage_id
    and m.status not in ('completed', 'walkover', 'cancelled');

  if v_open = 0 then
    update public.tournaments set status = 'finished'
    where id = p_tournament_id and status <> 'finished';
  else
    update public.tournaments set status = 'knockout'
    where id = p_tournament_id and status = 'finished';
  end if;
end
$$;

/*
  棄権したチームが後から入ってきた試合を決着させる（設計書 F-806）。

  例：準決勝の前にチーム1が棄権 → 準決勝は相手の不戦勝になり、敗者のチーム1が
  3位決定戦へ入る。もう一方の準決勝が終わって相手が決まった時点で、この関数が
  3位決定戦も不戦勝として確定させる。これが無いと棄権チームの未消化試合が残り、
  大会が完了できない。

  勝ち上がり先へ再帰する（ブラケットの深さは log2(枠数) なので浅い）。
*/
create function app.resolve_withdrawn_match(
  p_match_id uuid,
  p_actor_ref text,
  p_depth int default 0
) returns void
language plpgsql
set search_path = ''
as $$
declare
  m public.matches;
  v_before jsonb;
  v_format jsonb;
  v_target int;
  v_a_withdrawn boolean;
  v_b_withdrawn boolean;
  v_winner uuid;
  v_loser uuid;
begin
  if p_match_id is null or p_depth > 16 then
    return;
  end if;

  select * into m from public.matches where id = p_match_id for update;
  if not found then return; end if;
  if m.status in ('completed', 'walkover', 'cancelled') then return; end if;
  -- 相手が決まるまでは何もしない（決まった時点で呼び出し側から再度呼ばれる）
  if m.team_a_id is null or m.team_b_id is null then return; end if;

  select (withdrawn_at is not null) into v_a_withdrawn from public.teams where id = m.team_a_id;
  select (withdrawn_at is not null) into v_b_withdrawn from public.teams where id = m.team_b_id;
  if not coalesce(v_a_withdrawn, false) and not coalesce(v_b_withdrawn, false) then
    return;
  end if;

  v_before := app.match_snapshot(m);
  select match_format into v_format from public.stages where id = m.stage_id;
  v_target := app.walkover_legs(v_format);

  if coalesce(v_a_withdrawn, false) and coalesce(v_b_withdrawn, false) then
    update public.matches
    set status = 'cancelled', legs_a = null, legs_b = null, winner_team_id = null,
        board_id = null, version = version + 1
    where id = m.id
    returning * into m;

    perform app.place_in_next(m.next_match_id, m.next_slot, null);
    perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, null);
    perform app.log_match(m.id, 'cancel', 'system', p_actor_ref, v_before, app.match_snapshot(m));
  else
    if coalesce(v_a_withdrawn, false) then
      v_winner := m.team_b_id; v_loser := m.team_a_id;
    else
      v_winner := m.team_a_id; v_loser := m.team_b_id;
    end if;

    update public.matches
    set status = 'walkover',
        legs_a = case when m.team_a_id = v_winner then v_target else 0 end,
        legs_b = case when m.team_b_id = v_winner then v_target else 0 end,
        winner_team_id = v_winner,
        completed_at = now(),
        board_id = null,
        version = version + 1
    where id = m.id
    returning * into m;

    perform app.place_in_next(m.next_match_id, m.next_slot, v_winner);
    perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, v_loser);
    perform app.log_match(m.id, 'walkover', 'system', p_actor_ref, v_before, app.match_snapshot(m));
  end if;

  perform app.sync_tournament_completion(m.tournament_id, m.stage_id);
  perform app.resolve_withdrawn_match(m.next_match_id, p_actor_ref, p_depth + 1);
  perform app.resolve_withdrawn_match(m.loser_next_match_id, p_actor_ref, p_depth + 1);
end
$$;

-- ---------------------------------------------------------------- 呼び出しと開始

create function call_match(
  p_match_id uuid,
  p_board_id uuid,
  p_expected_version int,
  p_actor_type text,
  p_actor_ref text default null
) returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_before jsonb;
  v_board public.boards;
  v_busy int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status <> 'pending' then perform app.fail('INVALID_TRANSITION', m.status::text); end if;
  if m.team_a_id is null or m.team_b_id is null then
    perform app.fail('INVALID_TRANSITION', 'teams undecided');
  end if;

  -- 空き確認の前にボードと両チームをロックする。
  -- ロックしないと、別の試合への call_match が同時に走ったときに双方が「空いている」と
  -- 判断して同じボード・同じチームを二重に呼び出せる。
  -- チームは UUID 順にロックしてデッドロックを避ける。
  select * into v_board from public.boards where id = p_board_id for update;
  if not found or v_board.tournament_id <> m.tournament_id then
    perform app.fail('BOARD_UNAVAILABLE');
  end if;
  if not v_board.active then perform app.fail('BOARD_UNAVAILABLE', 'inactive'); end if;

  perform 1 from public.teams
  where id in (m.team_a_id, m.team_b_id)
  order by id
  for update;

  select count(*) into v_busy from public.matches
  where board_id = p_board_id and status in ('called', 'in_progress') and id <> m.id;
  if v_busy > 0 then perform app.fail('BOARD_BUSY'); end if;

  select count(*) into v_busy from public.matches
  where tournament_id = m.tournament_id
    and status in ('called', 'in_progress')
    and id <> m.id
    and (team_a_id in (m.team_a_id, m.team_b_id) or team_b_id in (m.team_a_id, m.team_b_id));
  if v_busy > 0 then perform app.fail('TEAM_BUSY'); end if;

  v_before := app.match_snapshot(m);
  update public.matches
  set status = 'called', board_id = p_board_id, called_at = now(), version = version + 1
  where id = p_match_id
  returning * into m;

  perform app.log_match(p_match_id, 'call', p_actor_type, p_actor_ref, v_before,
                               app.match_snapshot(m));
  return m;
end
$$;

create function uncall_match(
  p_match_id uuid,
  p_expected_version int,
  p_actor_type text,
  p_actor_ref text default null
) returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_before jsonb;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status <> 'called' then perform app.fail('INVALID_TRANSITION', m.status::text); end if;

  v_before := app.match_snapshot(m);
  update public.matches
  set status = 'pending', board_id = null, called_at = null, version = version + 1
  where id = p_match_id
  returning * into m;

  perform app.log_match(p_match_id, 'uncall', p_actor_type, p_actor_ref, v_before,
                               app.match_snapshot(m));
  return m;
end
$$;

create function start_match(
  p_match_id uuid,
  p_expected_version int,
  p_actor_type text,
  p_actor_ref text default null
) returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_before jsonb;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status <> 'called' then perform app.fail('INVALID_TRANSITION', m.status::text); end if;

  v_before := app.match_snapshot(m);
  update public.matches
  set status = 'in_progress', started_at = now(), version = version + 1
  where id = p_match_id
  returning * into m;

  perform app.log_match(p_match_id, 'start', p_actor_type, p_actor_ref, v_before,
                               app.match_snapshot(m));
  return m;
end
$$;

-- ---------------------------------------------------------------- 結果確定（設計書 13.2）

create function submit_match_result(
  p_match_id uuid,
  p_legs_a int,
  p_legs_b int,
  p_expected_version int,
  p_actor_type text,
  p_actor_ref text default null
) returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_before jsonb;
  v_format jsonb;
  v_winner uuid;
  v_loser uuid;
begin
  -- 1) 行ロックと前提確認
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status in ('completed', 'walkover') and p_actor_type <> 'staff' then
    perform app.fail('CONFLICT', 'already submitted');
  end if;
  if m.status = 'cancelled' then perform app.fail('INVALID_TRANSITION', 'cancelled'); end if;
  if m.team_a_id is null or m.team_b_id is null then
    perform app.fail('INVALID_TRANSITION', 'teams undecided');
  end if;

  select match_format into v_format from public.stages where id = m.stage_id;
  if not app.score_is_valid(v_format, p_legs_a, p_legs_b) then
    perform app.fail('INVALID_SCORE', format('%s-%s', p_legs_a, p_legs_b));
  end if;

  if p_legs_a > p_legs_b then
    v_winner := m.team_a_id; v_loser := m.team_b_id;
  elsif p_legs_a < p_legs_b then
    v_winner := m.team_b_id; v_loser := m.team_a_id;
  else
    v_winner := null; v_loser := null;  -- 引き分け（固定LEG形式で許可された場合のみ）
  end if;

  if v_winner is null and (m.next_match_id is not null or m.loser_next_match_id is not null) then
    -- 勝ち上がりが必要な試合で引き分けは成立しない
    perform app.fail('INVALID_SCORE', 'draw in knockout');
  end if;

  v_before := app.match_snapshot(m);

  -- 2) 結果の保存（board_id は解放する。13.2 の 6）
  update public.matches
  set legs_a = p_legs_a,
      legs_b = p_legs_b,
      winner_team_id = v_winner,
      status = 'completed',
      completed_at = now(),
      board_id = null,
      version = version + 1
  where id = p_match_id
  returning * into m;

  -- 3) 勝者を次の試合へ / 4) 敗者を3位決定戦へ
  perform app.place_in_next(m.next_match_id, m.next_slot, v_winner);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, v_loser);

  -- 送り先に棄権チームが揃ったら、その試合も不戦で決着させる
  perform app.resolve_withdrawn_match(m.next_match_id, p_actor_ref);
  perform app.resolve_withdrawn_match(m.loser_next_match_id, p_actor_ref);

  -- 5) ログ
  perform app.log_match(p_match_id, 'submit', p_actor_type, p_actor_ref, v_before,
                               app.match_snapshot(m));

  -- 6) 決勝ステージが終わっていれば大会を完了に
  perform app.sync_tournament_completion(m.tournament_id, m.stage_id);

  return m;
end
$$;

-- ---------------------------------------------------------------- 修正・取消（スタッフのみ）

create function correct_result(
  p_match_id uuid,
  p_legs_a int,
  p_legs_b int,
  p_expected_version int,
  p_actor_ref text default null
) returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_before jsonb;
  v_format jsonb;
  v_winner uuid;
  v_loser uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status not in ('completed', 'walkover') then
    perform app.fail('INVALID_TRANSITION', m.status::text);
  end if;

  select match_format into v_format from public.stages where id = m.stage_id;
  if not app.score_is_valid(v_format, p_legs_a, p_legs_b) then
    perform app.fail('INVALID_SCORE');
  end if;

  if p_legs_a > p_legs_b then
    v_winner := m.team_a_id; v_loser := m.team_b_id;
  elsif p_legs_a < p_legs_b then
    v_winner := m.team_b_id; v_loser := m.team_a_id;
  else
    v_winner := null; v_loser := null;
  end if;
  if v_winner is null and (m.next_match_id is not null or m.loser_next_match_id is not null) then
    perform app.fail('INVALID_SCORE', 'draw in knockout');
  end if;

  v_before := app.match_snapshot(m);

  -- 先に後続から外す（後続が pending でなければ LOCKED になる）
  perform app.place_in_next(m.next_match_id, m.next_slot, null);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, null);

  update public.matches
  set legs_a = p_legs_a,
      legs_b = p_legs_b,
      winner_team_id = v_winner,
      status = 'completed',
      version = version + 1
  where id = p_match_id
  returning * into m;

  perform app.place_in_next(m.next_match_id, m.next_slot, v_winner);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, v_loser);
  perform app.resolve_withdrawn_match(m.next_match_id, p_actor_ref);
  perform app.resolve_withdrawn_match(m.loser_next_match_id, p_actor_ref);

  perform app.log_match(p_match_id, 'correct', 'staff', p_actor_ref, v_before,
                               app.match_snapshot(m));
  perform app.sync_tournament_completion(m.tournament_id, m.stage_id);
  return m;
end
$$;

create function cancel_result(
  p_match_id uuid,
  p_expected_version int,
  p_actor_ref text default null
) returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_before jsonb;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if m.version <> p_expected_version then perform app.fail('CONFLICT'); end if;
  if m.status not in ('completed', 'walkover') then
    perform app.fail('INVALID_TRANSITION', m.status::text);
  end if;

  v_before := app.match_snapshot(m);

  perform app.place_in_next(m.next_match_id, m.next_slot, null);
  perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, null);

  update public.matches
  set legs_a = null,
      legs_b = null,
      winner_team_id = null,
      status = 'pending',
      called_at = null,
      started_at = null,
      completed_at = null,
      board_id = null,
      version = version + 1
  where id = p_match_id
  returning * into m;

  perform app.log_match(p_match_id, 'cancel', 'staff', p_actor_ref, v_before,
                               app.match_snapshot(m));
  -- 決勝の結果を取り消したら大会は「完了」ではなくなる
  perform app.sync_tournament_completion(m.tournament_id, m.stage_id);
  return m;
end
$$;

-- ---------------------------------------------------------------- 棄権（設計書 F-806）

create function withdraw_team(
  p_team_id uuid,
  p_policy text,
  p_actor_ref text default null
) returns setof public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams;
  m public.matches;
  v_before jsonb;
  v_format jsonb;
  v_target int;
  v_opponent uuid;
begin
  if p_policy not in ('walkover_loss', 'void') then
    perform app.fail('INVALID_ARGUMENT', p_policy);
  end if;

  select * into v_team from public.teams where id = p_team_id for update;
  if not found then perform app.fail('NOT_FOUND'); end if;
  if v_team.withdrawn_at is not null then perform app.fail('CONFLICT', 'already withdrawn'); end if;

  update public.teams set withdrawn_at = now() where id = p_team_id;

  for m in
    select * from public.matches
    where tournament_id = v_team.tournament_id
      and (team_a_id = p_team_id or team_b_id = p_team_id)
      and status not in ('completed', 'walkover', 'cancelled')
    order by seq_no
    for update
  loop
    -- resolve_withdrawn_match が先に決着させた試合をもう一度処理しないようにする
    select * into m from public.matches where id = m.id for update;
    if m.status in ('completed', 'walkover', 'cancelled') then
      continue;
    end if;

    v_before := app.match_snapshot(m);
    v_opponent := case when m.team_a_id = p_team_id then m.team_b_id else m.team_a_id end;

    if p_policy = 'void' or v_opponent is null then
      update public.matches
      set status = 'cancelled', legs_a = null, legs_b = null, winner_team_id = null,
          board_id = null, version = version + 1
      where id = m.id
      returning * into m;

      perform app.place_in_next(m.next_match_id, m.next_slot, null);
      perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, null);
      perform app.log_match(m.id, 'cancel', 'staff', p_actor_ref, v_before,
                                   app.match_snapshot(m));
    else
      select match_format into v_format from public.stages where id = m.stage_id;
      v_target := app.walkover_legs(v_format);

      update public.matches
      set status = 'walkover',
          legs_a = case when m.team_a_id = p_team_id then 0 else v_target end,
          legs_b = case when m.team_b_id = p_team_id then 0 else v_target end,
          winner_team_id = v_opponent,
          completed_at = now(),
          board_id = null,
          version = version + 1
      where id = m.id
      returning * into m;

      perform app.place_in_next(m.next_match_id, m.next_slot, v_opponent);
      perform app.place_in_next(m.loser_next_match_id, m.loser_next_slot, p_team_id);
      perform app.log_match(m.id, 'walkover', 'staff', p_actor_ref, v_before,
                                   app.match_snapshot(m));
    end if;

    perform app.sync_tournament_completion(m.tournament_id, m.stage_id);

    -- 敗者として送った先に棄権チームが入るので、その試合も解決する
    perform app.resolve_withdrawn_match(m.next_match_id, p_actor_ref);
    perform app.resolve_withdrawn_match(m.loser_next_match_id, p_actor_ref);

    -- 返すのは棄権で直接書き換えた試合だけ（連鎖で決着した試合は含まない）
    return next m;
  end loop;
end
$$;

-- ---------------------------------------------------------------- 実行権限

revoke all on function app.fail(text, text) from public, anon, authenticated;
revoke all on function app.match_snapshot(public.matches) from public, anon, authenticated;
revoke all on function app.log_match(uuid, text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function app.score_is_valid(jsonb, int, int) from public, anon, authenticated;
revoke all on function app.walkover_legs(jsonb) from public, anon, authenticated;
revoke all on function app.place_in_next(uuid, char, uuid) from public, anon, authenticated;
revoke all on function app.sync_tournament_completion(uuid, uuid) from public, anon, authenticated;
revoke all on function app.resolve_withdrawn_match(uuid, text, int) from public, anon, authenticated;

revoke all on function call_match(uuid, uuid, int, text, text) from public, anon, authenticated;
revoke all on function uncall_match(uuid, int, text, text) from public, anon, authenticated;
revoke all on function start_match(uuid, int, text, text) from public, anon, authenticated;
revoke all on function submit_match_result(uuid, int, int, int, text, text) from public, anon, authenticated;
revoke all on function correct_result(uuid, int, int, int, text) from public, anon, authenticated;
revoke all on function cancel_result(uuid, int, text) from public, anon, authenticated;
revoke all on function withdraw_team(uuid, text, text) from public, anon, authenticated;

-- Server Actions だけが呼べる（サービスロールキー経由）
grant execute on function call_match(uuid, uuid, int, text, text) to service_role;
grant execute on function uncall_match(uuid, int, text, text) to service_role;
grant execute on function start_match(uuid, int, text, text) to service_role;
grant execute on function submit_match_result(uuid, int, int, int, text, text) to service_role;
grant execute on function correct_result(uuid, int, int, int, text) to service_role;
grant execute on function cancel_result(uuid, int, text) to service_role;
grant execute on function withdraw_team(uuid, text, text) to service_role;
