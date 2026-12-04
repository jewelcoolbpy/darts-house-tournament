import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDb, type Db } from './helpers';

let db: Db;

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into stores (id, name) values ('10000000-0000-4000-8000-0000000000bb', '店舗');

    -- 181日前の大会（削除対象）と 179日前の大会（保持）
    insert into tournaments (id, store_id, name, event_date, public_slug, entry_mode, pin_hash, screen_token, status)
    values
      ('20000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000bb', '古い大会',
       current_date - 181, 'oldslug1', 'admin_entry', 'h', 't', 'finished'),
      ('20000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-0000000000bb', '最近の大会',
       current_date - 179, 'newslug1', 'admin_entry', 'h', 't', 'finished'),
      ('20000000-0000-4000-8000-0000000000b3', '10000000-0000-4000-8000-0000000000bb', '未完了の古い大会',
       current_date - 400, 'oldslug2', 'admin_entry', 'h', 't', 'group_stage');

    insert into teams (tournament_id, entry_no, name, private_note) values
      ('20000000-0000-4000-8000-0000000000b1', 1, '古いチーム', '連絡先090-0000-0000'),
      ('20000000-0000-4000-8000-0000000000b2', 1, '最近のチーム', '連絡先090-1111-1111'),
      ('20000000-0000-4000-8000-0000000000b3', 1, '未完了のチーム', '連絡先090-2222-2222');
  `);
});

afterAll(async () => {
  await db?.close();
});

describe('purge_expired_private_notes（設計書 14「個人情報」）', () => {
  it('180日を超えた大会の private_note だけ消す', async () => {
    const result = await db.query<{ purge_expired_private_notes: number }>(
      `select app.purge_expired_private_notes()`,
    );
    // 181日前と400日前の2件
    expect(result[0]?.purge_expired_private_notes).toBe(2);

    const rows = await db.query<{ name: string; private_note: string | null }>(
      `select name, private_note from teams order by name`,
    );
    const byName = new Map(rows.map((r) => [r.name, r.private_note]));
    expect(byName.get('古いチーム')).toBeNull();
    expect(byName.get('未完了のチーム')).toBeNull();
    expect(byName.get('最近のチーム')).toBe('連絡先090-1111-1111');
  });

  it('2回目は対象が無くなる（冪等）', async () => {
    const result = await db.query<{ purge_expired_private_notes: number }>(
      `select app.purge_expired_private_notes()`,
    );
    expect(result[0]?.purge_expired_private_notes).toBe(0);
  });

  it('保持日数は引数で変えられる', async () => {
    const result = await db.query<{ purge_expired_private_notes: number }>(
      `select app.purge_expired_private_notes(100)`,
    );
    expect(result[0]?.purge_expired_private_notes).toBe(1);
  });

  it('anon は実行できない', async () => {
    const rows = await db.query<{ anon: boolean; service: boolean }>(
      `select has_function_privilege('anon', 'app.purge_expired_private_notes(int)', 'EXECUTE') as anon,
              has_function_privilege('service_role', 'app.purge_expired_private_notes(int)', 'EXECUTE') as service`,
    );
    expect(rows[0]).toEqual({ anon: false, service: true });
  });
});

describe('将来オブジェクトの既定権限（12.5）', () => {
  it('マイグレーション後に作ったテーブル・ビューは anon に露出しない', async () => {
    await db.exec(`
      create table later_table (id uuid primary key default gen_random_uuid(), memo text);
      create view later_view as select id from later_table;
    `);

    const rows = await db.query<{ t: boolean; v: boolean }>(
      `select has_table_privilege('anon', 'later_table', 'SELECT') as t,
              has_table_privilege('anon', 'later_view', 'SELECT') as v`,
    );
    expect(rows[0]).toEqual({ t: false, v: false });
  });

  it('app スキーマに足したヘルパーは anon から到達できない', async () => {
    // PostgreSQL は新規関数の EXECUTE を PUBLIC に与えるため、関数権限では守れない。
    // app スキーマの USAGE を与えないことで到達不能にしている
    await db.exec(`create function app.later_helper() returns int language sql as $$ select 1 $$`);
    const priv = await db.query<{ f: boolean; usage: boolean }>(
      `select has_function_privilege('anon', 'app.later_helper()', 'EXECUTE') as f,
              has_schema_privilege('anon', 'app', 'USAGE') as usage`,
    );
    expect(priv[0]?.usage).toBe(false);

    await db.as('anon');
    const message = await db.failure(`select app.later_helper()`);
    expect(message).toMatch(/permission denied for schema app/i);
    await db.asOwner();
  });

  it('後から public に作った関数も anon / authenticated から実行できない', async () => {
    await db.exec(`create function public.later_rpc() returns int language sql as $$ select 1 $$`);
    const rows = await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', 'public.later_rpc()', 'EXECUTE') as anon,
              has_function_privilege('authenticated', 'public.later_rpc()', 'EXECUTE') as authed`,
    );
    expect(rows[0]).toEqual({ anon: false, authed: false });
  });

  it('public スキーマの関数は、公開RPC以外は anon が実行できない', async () => {
    // 静的化後、anon は参加者向けRPC（verify_pin / select_participant_team / start_match / submit_match_result）だけ実行できる
    const allowed = new Set(['verify_pin', 'select_participant_team', 'start_match', 'submit_match_result']);
    const rows = await db.query<{ name: string; anon: boolean }>(
      `select p.proname as name, has_function_privilege('anon', p.oid, 'EXECUTE') as anon
       from pg_proc p where p.pronamespace = 'public'::regnamespace order by p.proname`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.anon, row.name).toBe(allowed.has(row.name));
    }
  });
});
