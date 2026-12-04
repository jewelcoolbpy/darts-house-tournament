-- pgTAP。実 Supabase（Docker）で `supabase test db` が実行する。
--
-- PGlite 側の TypeScript テスト（supabase/tests/*.test.ts）と役割を分ける:
--   * ここ      : 本番と同じ PostgreSQL / Supabase の既定権限で、フェーズ2の完了条件を確認する
--   * PGlite 側 : 同じ検証をローカルで高速に回す（Docker 不要）
--
-- 完了条件（設計書 15.2 フェーズ2）: anon で書き込めないことを SQL テストで確認する。

begin;
select plan(41);

-- ---------------------------------------------------------------- RLS

select ok(
  (select bool_and(relrowsecurity) from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'r'),
  '全テーブルで RLS が有効'
);

select is(
  (select count(*)::int from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'r'),
  17,
  '設計書 12.1 のテーブルがある'
);

select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and cmd <> 'SELECT'),
  0,
  '書き込み系のポリシーは存在しない'
);

-- ---------------------------------------------------------------- anon の表権限

select is(
  (select count(*)::int
   from information_schema.tables t
   cross join lateral (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as p(priv)
   where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
     and has_table_privilege('anon', format('%I.%I', t.table_schema, t.table_name), p.priv)),
  0,
  'anon は元テーブルに一切の権限を持たない'
);

select is(
  (select count(*)::int
   from information_schema.tables t
   cross join lateral (values ('INSERT'), ('UPDATE'), ('DELETE')) as p(priv)
   where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
     and has_table_privilege('authenticated', format('%I.%I', t.table_schema, t.table_name), p.priv)),
  0,
  'authenticated も書き込み権限を持たない'
);

-- ---------------------------------------------------------------- anon が実際に書けないこと

set local role anon;

select throws_ok($$ insert into stores (name) values ('x') $$, '42501', null, 'anon は stores に insert できない');
select throws_ok($$ insert into tournaments (store_id, name, event_date, public_slug, entry_mode, pin_hash, screen_token) values (gen_random_uuid(), 'x', current_date, 'slug1234', 'admin_entry', 'h', 't') $$, '42501', null, 'anon は tournaments に insert できない');
select throws_ok($$ insert into teams (tournament_id, entry_no) values (gen_random_uuid(), 1) $$, '42501', null, 'anon は teams に insert できない');
select throws_ok($$ insert into matches (tournament_id, stage_id, round_no, seq_no) values (gen_random_uuid(), gen_random_uuid(), 1, 1) $$, '42501', null, 'anon は matches に insert できない');
select throws_ok($$ insert into result_logs (match_id, action, actor_type) values (gen_random_uuid(), 'submit', 'player') $$, '42501', null, 'anon は result_logs に insert できない');

select throws_ok($$ update tournaments set name = 'x' $$, '42501', null, 'anon は tournaments を update できない');
select throws_ok($$ update matches set legs_a = 2 $$, '42501', null, 'anon は matches を update できない');
select throws_ok($$ delete from teams $$, '42501', null, 'anon は teams を delete できない');
select throws_ok($$ delete from matches $$, '42501', null, 'anon は matches を delete できない');

select throws_ok($$ select * from tournaments $$, '42501', null, 'anon は tournaments を select できない');
select throws_ok($$ select * from teams $$, '42501', null, 'anon は teams を select できない');
select throws_ok($$ select * from matches $$, '42501', null, 'anon は matches を select できない');

-- 公開ビューは読める
select lives_ok($$ select * from public_tournaments limit 1 $$, 'anon は public_tournaments を select できる');
select lives_ok($$ select * from public_matches limit 1 $$, 'anon は public_matches を select できる');

-- スタッフ専用RPCは anon から呼べない（permission denied）
select throws_ok(
  $$ select call_match(gen_random_uuid(), gen_random_uuid(), 0) $$,
  '42501', null, 'anon は call_match を呼べない'
);
-- 参加者RPCは EXECUTE はあるが、トークンなしでは FORBIDDEN（例外コードは P0001）
select throws_ok(
  $$ select submit_match_result(gen_random_uuid(), 2, 0, 0, null) $$,
  'P0001', null, 'anon はトークンなしで submit_match_result を実行できない'
);

-- ヘルパーのスキーマにも到達できない
select throws_ok($$ select app.is_store_member(gen_random_uuid()) $$, '42501', null, 'anon は app スキーマに到達できない');

reset role;

-- ---------------------------------------------------------------- 公開ビュー

select is(
  (select count(*)::int from information_schema.views where table_schema = 'public'),
  9,
  '公開ビューが9つある'
);

select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'public' and table_name like 'public\_%'
     and column_name in ('pin_hash', 'screen_token', 'private_note', 'edit_token_hash')),
  0,
  '公開ビューに非公開列が無い'
);

select ok(
  (select bool_and('security_invoker=false' = any(coalesce(c.reloptions, array['x'])))
   from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'),
  '公開ビューは security_invoker = false'
);

select is(
  (select count(*)::int from public_tournaments where status = 'draft'),
  0,
  'draft の大会は公開ビューに出ない'
);

select is(
  (select count(*)::int from public_matches m
   join tournaments t on t.id = m.tournament_id
   where t.status in ('entry_open', 'drawing')),
  0,
  '組み合わせ確定前の試合は公開ビューに出ない'
);

-- ---------------------------------------------------------------- RPC の権限

-- anon が実行できる public 関数は、参加者向けの4つだけ（設計書 12.5）
select is(
  (select count(*)::int from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('anon', p.oid, 'EXECUTE')),
  4,
  'anon が実行できる public 関数は参加者RPCの4つだけ'
);
select ok(has_function_privilege('anon', 'public.verify_pin(text,text,text)', 'EXECUTE'), 'anon は verify_pin を呼べる');
select ok(has_function_privilege('anon', 'public.select_participant_team(text,uuid,uuid)', 'EXECUTE'), 'anon は select_participant_team を呼べる');
select ok(has_function_privilege('anon', 'public.start_match(uuid,int,text)', 'EXECUTE'), 'anon は start_match を呼べる');
select ok(has_function_privilege('anon', 'public.submit_match_result(uuid,int,int,int,text)', 'EXECUTE'), 'anon は submit_match_result を呼べる');

-- スタッフ専用RPCは anon から実行できない
select ok(not has_function_privilege('anon', 'public.call_match(uuid,uuid,int)', 'EXECUTE'), 'anon は call_match を呼べない');
select ok(not has_function_privilege('anon', 'public.correct_result(uuid,int,int,int)', 'EXECUTE'), 'anon は correct_result を呼べない');
select ok(not has_function_privilege('anon', 'public.withdraw_team(uuid,text)', 'EXECUTE'), 'anon は withdraw_team を呼べない');

-- 旧シグネチャ（actor引数つき）の関数は残っていない
select is(
  (select count(*)::int from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('submit_match_result','call_match','withdraw_team')
     and pg_get_function_identity_arguments(p.oid) like '%text, text%'),
  0,
  '旧シグネチャ（actor引数つき）のRPCは存在しない'
);

select ok(not has_schema_privilege('anon', 'app', 'USAGE'), 'anon は app スキーマの USAGE を持たない');

-- 今後 public に関数を足しても anon から実行できないこと（既定権限が効いているか）
create function public.later_rpc_probe() returns int language sql as $$ select 1 $$;
select ok(
  not has_function_privilege('anon', 'public.later_rpc_probe()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.later_rpc_probe()', 'EXECUTE'),
  '後から public に作った関数も anon / authenticated から実行できない'
);

-- ---------------------------------------------------------------- 自動削除のスケジュール

select ok(
  not exists (select 1 from pg_extension where extname = 'pg_cron')
    or exists (select 1 from cron.job where jobname = 'purge-expired-private-notes'),
  'pg_cron があれば private_note の削除ジョブが登録されている（設計書 14）'
);

-- ---------------------------------------------------------------- seed

select ok(
  (select count(*)::int from teams tm
   join tournaments t on t.id = tm.tournament_id
   where t.public_slug = 'dec-house-28') = 28,
  'seed に28チームの大会がある'
);

select ok(
  (select status::text from tournaments where public_slug = 'nov-house-done') = 'finished',
  'seed に完了済みの大会がある'
);

select * from finish();
rollback;
