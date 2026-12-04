-- ステップC：PIN検証と参加者トークン（設計書 3.2 / 12.5 / 13.1 / 14）。
--
-- すべて SECURITY DEFINER。ブラウザが anon key で直接呼ぶ。
-- 重要：失敗・ロックは例外（raise）ではなく {ok:false} を RETURN してコミットする。
--       raise すると同じトランザクションの失敗回数更新までロールバックされ、レート制限が無効になる（レビュー指摘）。
-- pgcrypto は extensions スキーマに完全修飾で呼ぶ（search_path='' のため）。

-- ---------------------------------------------------------------- 定数・ヘルパー

-- トークンのハッシュ（sha256 hex）
create function app.token_hash(p_token text) returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex')
$$;

-- 大会当日中の有効期限：event_date 翌日 05:00（Asia/Tokyo）を UTC で返す
create function app.session_expiry(p_tournament_id uuid) returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((t.event_date + 1) + time '05:00') at time zone 'Asia/Tokyo'
  from public.tournaments t where t.id = p_tournament_id
$$;

-- 参加者トークンを検証し team_id を返す（無効・期限切れは例外。書き込みRPCの入口で使う）
create function app.verify_participant(p_tournament_id uuid, p_token text)
returns table (session_id uuid, team_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare s public.participant_sessions;
begin
  if p_token is null or p_token = '' then
    raise exception 'FORBIDDEN' using errcode = 'P0001', detail = 'no token';
  end if;
  select * into s from public.participant_sessions
  where tournament_id = p_tournament_id and token_hash = app.token_hash(p_token)
  for update;
  if not found then
    raise exception 'FORBIDDEN' using errcode = 'P0001', detail = 'bad token';
  end if;
  if s.expires_at <= now() then
    raise exception 'TOKEN_EXPIRED' using errcode = 'P0001';
  end if;
  update public.participant_sessions set last_used_at = now() where id = s.id;
  session_id := s.id;
  team_id := s.team_id;
  return next;
end
$$;

-- ---------------------------------------------------------------- PIN検証＋トークン発行

create function verify_pin(p_slug text, p_pin text, p_client_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tournaments;
  v_dev public.pin_attempts;
  v_trn public.pin_attempts_tournament;
  v_now timestamptz := now();
  v_token text;
  v_session_id uuid;
  -- しきい値（設計書 14）
  c_dev_max int := 5;             -- 端末別：5回で10分ロック
  c_dev_lock interval := interval '10 minutes';
  c_trn_max int := 100;           -- 大会別：補助。1時間で100回誤PINでロック
  c_trn_lock interval := interval '1 hour';
  c_trn_window interval := interval '1 hour';
begin
  if p_client_id is null or char_length(p_client_id) not between 8 and 64 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_CLIENT', 'message', 'client_id');
  end if;
  if p_pin is null or char_length(p_pin) not between 1 and 32 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PIN', 'message', 'pin');
  end if;

  select * into v_t from public.tournaments where public_slug = p_slug;
  -- 結果入力があるのは予選・決勝進行中だけ。それ以外は存在を明かさず NOT_FOUND
  if not found or v_t.status not in ('group_stage', 'knockout') then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'tournament');
  end if;

  -- 端末別カウンタを直列化（INSERT→FOR UPDATE）
  insert into public.pin_attempts (tournament_id, client_id)
  values (v_t.id, p_client_id)
  on conflict (tournament_id, client_id) do nothing;
  select * into v_dev from public.pin_attempts
  where tournament_id = v_t.id and client_id = p_client_id for update;

  insert into public.pin_attempts_tournament (tournament_id)
  values (v_t.id) on conflict (tournament_id) do nothing;
  select * into v_trn from public.pin_attempts_tournament
  where tournament_id = v_t.id for update;

  -- 大会別ウィンドウのリセット
  if v_trn.window_started_at < v_now - c_trn_window then
    update public.pin_attempts_tournament
    set window_started_at = v_now, failed_count = 0, locked_until = null
    where tournament_id = v_t.id
    returning * into v_trn;
  end if;

  -- ロック中なら待たせる（更新はコミットする）
  if v_dev.locked_until is not null and v_dev.locked_until > v_now then
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'message', 'device',
      'retryAt', v_dev.locked_until);
  end if;
  if v_trn.locked_until is not null and v_trn.locked_until > v_now then
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'message', 'tournament',
      'retryAt', v_trn.locked_until);
  end if;

  -- PIN照合（bcrypt）
  if extensions.crypt(p_pin, v_t.pin_hash) = v_t.pin_hash then
    -- 成功：カウンタをリセットしてトークン発行
    update public.pin_attempts set failed_count = 0, locked_until = null, updated_at = v_now
    where tournament_id = v_t.id and client_id = p_client_id;

    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    insert into public.participant_sessions (tournament_id, token_hash, expires_at)
    values (v_t.id, app.token_hash(v_token), app.session_expiry(v_t.id))
    returning id into v_session_id;

    return jsonb_build_object('ok', true, 'data', jsonb_build_object(
      'token', v_token,
      'tournamentId', v_t.id,
      'sessionId', v_session_id,
      'expiresAt', app.session_expiry(v_t.id)
    ));
  end if;

  -- 失敗：両カウンタを加算（必要ならロック）。更新はコミットされる
  update public.pin_attempts
  set failed_count = v_dev.failed_count + 1,
      locked_until = case when v_dev.failed_count + 1 >= c_dev_max then v_now + c_dev_lock else null end,
      updated_at = v_now
  where tournament_id = v_t.id and client_id = p_client_id
  returning * into v_dev;

  update public.pin_attempts_tournament
  set failed_count = v_trn.failed_count + 1,
      locked_until = case when v_trn.failed_count + 1 >= c_trn_max then v_now + c_trn_lock else locked_until end
  where tournament_id = v_t.id
  returning * into v_trn;

  return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'bad pin',
    'remaining', greatest(c_dev_max - v_dev.failed_count, 0));
end
$$;

-- ---------------------------------------------------------------- チーム選択

create function select_participant_team(p_token text, p_tournament_id uuid, p_team_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_session uuid; v_exists boolean;
begin
  select session_id into v_session from app.verify_participant(p_tournament_id, p_token);

  -- チームが同じ大会に実在するか
  select exists (select 1 from public.teams where id = p_team_id and tournament_id = p_tournament_id)
  into v_exists;
  if not v_exists then
    raise exception 'NOT_FOUND' using errcode = 'P0001', detail = 'team';
  end if;

  update public.participant_sessions set team_id = p_team_id where id = v_session;
  return jsonb_build_object('ok', true, 'data', jsonb_build_object('teamId', p_team_id));
end
$$;

-- ---------------------------------------------------------------- 実行権限

revoke all on function app.token_hash(text) from public, anon, authenticated;
revoke all on function app.session_expiry(uuid) from public, anon, authenticated;
revoke all on function app.verify_participant(uuid, text) from public, anon, authenticated;
revoke all on function verify_pin(text, text, text) from public, anon, authenticated;
revoke all on function select_participant_team(text, uuid, uuid) from public, anon, authenticated;

-- 参加者（anon）とスタッフ（authenticated）が呼ぶ
grant execute on function verify_pin(text, text, text) to anon, authenticated;
grant execute on function select_participant_team(text, uuid, uuid) to anon, authenticated;
