-- 設計書 14「個人情報」：大会終了180日後に private_note を自動削除する
--
-- 起算点は tournaments.event_date（not null）にする。
-- 「finished に遷移した時刻」は、大会が最後まで入力されずに終わると永遠に来ないため使わない。
--
-- 実行はスケジューラに任せる。pg_cron が使える環境では日次で登録し、
-- 使えない環境（ローカルの PGlite など）では関数だけ作って NOTICE を出す。
-- 本番では初回デプロイ後に `select * from cron.job` で登録を確認する。

create function app.purge_expired_private_notes(p_retention_days int default 180) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  with purged as (
    update public.teams tm
    set private_note = null
    where tm.private_note is not null
      and exists (
        select 1 from public.tournaments t
        where t.id = tm.tournament_id
          and t.event_date < (current_date - p_retention_days)
      )
    returning 1
  )
  select count(*) into v_count from purged;

  return v_count;
end
$$;

revoke all on function app.purge_expired_private_notes(int) from public, anon, authenticated;
grant execute on function app.purge_expired_private_notes(int) to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule(
        'purge-expired-private-notes',
        '30 19 * * *',  -- UTC 19:30 = Asia/Tokyo 04:30
        'select app.purge_expired_private_notes()'
      );
      raise notice 'scheduled purge-expired-private-notes via pg_cron';
    exception
      when others then
        -- 握りつぶすと「180日後に自動削除」（設計書 14）が動かないまま CI が緑になる。
        -- pg_cron が使える環境で登録に失敗したなら、それは直すべき問題なので止める。
        raise exception 'pg_cron scheduling failed: % %', sqlstate, sqlerrm;
    end;
  else
    raise notice 'pg_cron is not available; schedule purge_expired_private_notes() externally';
  end if;
end
$$;
