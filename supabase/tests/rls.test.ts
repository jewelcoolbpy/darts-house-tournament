import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ALL_TABLES, createDb, type Db } from './helpers';

let db: Db;

/** 2店舗・2大会ぶんの最小データ。スタッフAは店舗1だけに所属する */
const fixture = {
  storeA: '11111111-1111-4111-8111-111111111111',
  storeB: '22222222-2222-4222-8222-222222222222',
  staffA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  staffB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  outsider: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  tournamentA: '33333333-3333-4333-8333-333333333333',
  tournamentB: '44444444-4444-4444-8444-444444444444',
  teamA: '55555555-5555-4555-8555-555555555555',
};

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into auth.users (id, email) values
      ('${fixture.staffA}', 'a@example.com'),
      ('${fixture.staffB}', 'b@example.com'),
      ('${fixture.outsider}', 'c@example.com');

    insert into stores (id, name) values
      ('${fixture.storeA}', '店舗A'),
      ('${fixture.storeB}', '店舗B');

    insert into store_members (store_id, user_id, role) values
      ('${fixture.storeA}', '${fixture.staffA}', 'owner'),
      ('${fixture.storeB}', '${fixture.staffB}', 'owner');

    insert into tournaments (id, store_id, name, event_date, public_slug, entry_mode, pin_hash, screen_token, status)
    values
      ('${fixture.tournamentA}', '${fixture.storeA}', '店舗Aの大会', '2026-12-05', 'slugAAAA1', 'admin_entry', 'hash', 'token', 'group_stage'),
      ('${fixture.tournamentB}', '${fixture.storeB}', '店舗Bの大会', '2026-12-05', 'slugBBBB1', 'admin_entry', 'hash', 'token', 'group_stage');

    insert into teams (id, tournament_id, entry_no, name)
    values ('${fixture.teamA}', '${fixture.tournamentA}', 1, 'チーム1');
  `);
});

afterAll(async () => {
  await db?.close();
});

describe('RLS（設計書 12.5）', () => {
  it('全テーブルで RLS が有効', async () => {
    const rows = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class
       where relnamespace = 'public'::regnamespace and relkind = 'r'
       order by relname`,
    );
    expect(rows).toHaveLength(ALL_TABLES.length);
    for (const row of rows) {
      expect(row.relrowsecurity, row.relname).toBe(true);
    }
  });

  it('書き込み系のポリシーは1つも存在しない', async () => {
    const rows = await db.query<{ tablename: string; cmd: string; policyname: string }>(
      `select tablename, cmd, policyname from pg_policies where schemaname = 'public'`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.cmd, `${row.tablename}.${row.policyname}`).toBe('SELECT');
    }
  });
});

describe('anon は元テーブルに触れない（フェーズ2の完了条件）', () => {
  it('anon は全テーブルに INSERT できない', async () => {
    await db.as('anon');
    for (const table of ALL_TABLES) {
      const message = await db.failure(`insert into ${table} default values`);
      expect(message, `insert ${table}`).not.toBeNull();
      expect(message, `insert ${table}`).toMatch(/permission denied|violates|null value|cannot insert/i);
    }
    await db.asOwner();
  });

  it('anon は全テーブルを UPDATE / DELETE できない', async () => {
    // テーブルごとに実在する列を1つ拾って UPDATE を組む（store_members のように id が無い表がある）
    const columns = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, min(column_name) as column_name
       from information_schema.columns
       where table_schema = 'public'
       group by table_name`,
    );
    const columnOf = new Map(columns.map((c) => [c.table_name, c.column_name]));

    await db.as('anon');
    for (const table of ALL_TABLES) {
      const column = columnOf.get(table);
      expect(column, `column for ${table}`).toBeDefined();
      const update = await db.failure(`update ${table} set ${String(column)} = ${String(column)}`);
      expect(update, `update ${table}`).toMatch(/permission denied/i);
      const del = await db.failure(`delete from ${table}`);
      expect(del, `delete ${table}`).toMatch(/permission denied/i);
    }
    await db.asOwner();
  });

  it('権限カタログ上も anon には一切の表権限が無い', async () => {
    for (const table of ALL_TABLES) {
      const rows = await db.query<{ select: boolean; insert: boolean; update: boolean; delete: boolean }>(
        `select has_table_privilege('anon', $1, 'SELECT') as select,
                has_table_privilege('anon', $1, 'INSERT') as insert,
                has_table_privilege('anon', $1, 'UPDATE') as update,
                has_table_privilege('anon', $1, 'DELETE') as delete`,
        [table],
      );
      expect(rows[0], table).toEqual({ select: false, insert: false, update: false, delete: false });
    }
  });

  it('authenticated は SELECT だけ。セッション/PINテーブルは一切の権限なし（RPC専用）', async () => {
    // 参加者トークン・PIN失敗回数は RPC（SECURITY DEFINER）からしか触らない
    const rpcOnly = new Set(['participant_sessions', 'pin_attempts', 'pin_attempts_tournament']);
    for (const table of ALL_TABLES) {
      const rows = await db.query<{ select: boolean; insert: boolean; update: boolean; delete: boolean }>(
        `select has_table_privilege('authenticated', $1, 'SELECT') as select,
                has_table_privilege('authenticated', $1, 'INSERT') as insert,
                has_table_privilege('authenticated', $1, 'UPDATE') as update,
                has_table_privilege('authenticated', $1, 'DELETE') as delete`,
        [table],
      );
      const expectedSelect = !rpcOnly.has(table);
      expect(rows[0], table).toEqual({ select: expectedSelect, insert: false, update: false, delete: false });
    }
  });

  it('anon は元テーブルを SELECT できない', async () => {
    await db.as('anon');
    for (const table of ALL_TABLES) {
      const message = await db.failure(`select * from ${table} limit 1`);
      expect(message, `select ${table}`).toMatch(/permission denied/i);
    }
    await db.asOwner();
  });

  it('anon は所属判定ヘルパーに到達できない（app スキーマの USAGE が無い）', async () => {
    await db.as('anon');
    const message = await db.failure(`select app.is_store_member('${fixture.storeA}')`);
    expect(message).toMatch(/permission denied for schema app/i);
    await db.asOwner();
  });
});

describe('スタッフは自店舗の行だけ読める', () => {
  it('所属店舗の大会は読める', async () => {
    await db.as('authenticated', fixture.staffA);
    const rows = await db.query<{ name: string }>(`select name from tournaments order by name`);
    expect(rows.map((r) => r.name)).toEqual(['店舗Aの大会']);
    await db.asOwner();
  });

  it('他店舗の大会は見えない', async () => {
    await db.as('authenticated', fixture.staffB);
    const rows = await db.query<{ name: string }>(`select name from tournaments order by name`);
    expect(rows.map((r) => r.name)).toEqual(['店舗Bの大会']);
    await db.asOwner();
  });

  it('どこにも所属しないユーザーは何も見えない', async () => {
    await db.as('authenticated', fixture.outsider);
    for (const table of ['stores', 'store_members', 'tournaments', 'teams']) {
      const rows = await db.query<{ count: number }>(`select count(*)::int as count from ${table}`);
      expect(rows[0]?.count, table).toBe(0);
    }
    await db.asOwner();
  });

  it('スタッフでも書き込みはできない', async () => {
    await db.as('authenticated', fixture.staffA);
    const message = await db.failure(
      `update tournaments set name = '書き換え' where id = '${fixture.tournamentA}'`,
    );
    expect(message).toMatch(/permission denied/i);
    await db.asOwner();
  });

  it('従属テーブルも店舗で絞られる', async () => {
    await db.as('authenticated', fixture.staffA);
    const teams = await db.query<{ count: number }>(`select count(*)::int as count from teams`);
    expect(teams[0]?.count).toBe(1);
    await db.as('authenticated', fixture.staffB);
    const other = await db.query<{ count: number }>(`select count(*)::int as count from teams`);
    expect(other[0]?.count).toBe(0);
    await db.asOwner();
  });
});
