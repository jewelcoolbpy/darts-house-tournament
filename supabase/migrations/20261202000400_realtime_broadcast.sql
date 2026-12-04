-- 設計書 13.3：リアルタイム同期（Broadcast）
--
-- 大会単位のチャンネル `tournament:{id}` に「変わったテーブル名と行ID」だけを配信する。
-- クライアントは通知を受けて TanStack Query のキーを無効化し、公開ビューから再取得する。
--
-- Supabase の realtime.broadcast_changes() は OLD/NEW の行全体を配信するため使わない
-- （pin_hash や private_note が配信に乗ってしまう）。payload は最小限に自分で組む。
--
-- private = false（公開チャンネル）にしている理由:
--   参加者・閲覧者はログインしないため、private チャンネルの購読には匿名サインインか
--   realtime.messages のポリシー整備が必要になる。payload にはテーブル名と行IDしか無く
--   情報は漏れないので、確実に届く公開チャンネルを選ぶ。
--   代わりに anon キー保持者が偽の無効化イベントを送れるため、クライアント側は
--   「payload を信じず必ず DB から再取得」「300ms デバウンス」で受け止める（13.3）。
--   private = true に変える場合は下の app.broadcast_private() を true にし、
--   realtime.messages に anon/authenticated の SELECT 専用ポリシーを足す。

create function app.broadcast_private() returns boolean
language sql
immutable
as $$ select false $$;

create function app.broadcast_change() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_tournament_id uuid;
  v_row_id uuid;
begin
  if tg_op = 'DELETE' then
    v_row := old;
  else
    v_row := new;
  end if;

  if tg_table_name = 'tournaments' then
    v_tournament_id := v_row.id;
    v_row_id := v_row.id;
  elsif tg_table_name = 'groups' then
    v_row_id := v_row.id;
    select s.tournament_id into v_tournament_id
    from public.stages s where s.id = v_row.stage_id;
  else
    -- matches / teams は tournament_id を直接持つ
    v_row_id := v_row.id;
    v_tournament_id := v_row.tournament_id;
  end if;

  if v_tournament_id is null then
    return null;
  end if;

  begin
    perform realtime.send(
      jsonb_build_object('table', tg_table_name, 'id', v_row_id, 'op', tg_op),
      'change',
      'tournament:' || v_tournament_id::text,
      app.broadcast_private()
    );
  exception
    when others then
      -- 配信の失敗で結果確定を巻き戻さない。再接続時の全体再取得が保険になる（13.3）
      raise warning 'realtime broadcast failed: % %', sqlstate, sqlerrm;
  end;

  return null;
end
$$;

create trigger tournaments_broadcast after insert or update or delete on tournaments
  for each row execute function app.broadcast_change();

create trigger teams_broadcast after insert or update or delete on teams
  for each row execute function app.broadcast_change();

create trigger groups_broadcast after insert or update or delete on groups
  for each row execute function app.broadcast_change();

create trigger matches_broadcast after insert or update or delete on matches
  for each row execute function app.broadcast_change();

revoke all on function app.broadcast_change() from public, anon, authenticated;
revoke all on function app.broadcast_private() from public, anon, authenticated;
