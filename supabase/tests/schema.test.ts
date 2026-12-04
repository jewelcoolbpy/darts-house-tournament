import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ALL_TABLES, createDb, type Db } from './helpers';

let db: Db;

beforeAll(async () => {
  db = await createDb();
});

afterAll(async () => {
  await db?.close();
});

describe('マイグレーション（設計書 12.1 / 12.3）', () => {
  it('12.1 の12テーブルがすべて作られる', async () => {
    const rows = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE'
       order by table_name`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([...ALL_TABLES].sort());
  });

  it('enum は仕様どおりの値を持つ', async () => {
    const rows = await db.query<{ typname: string; labels: string[] }>(
      `select t.typname, array_agg(e.enumlabel order by e.enumsortorder) as labels
       from pg_type t join pg_enum e on e.enumtypid = t.oid
       where t.typname in ('tournament_status', 'match_status')
       group by t.typname order by t.typname`,
    );
    const byName = new Map(rows.map((r) => [r.typname, r.labels]));
    expect(byName.get('match_status')).toEqual([
      'pending',
      'called',
      'in_progress',
      'completed',
      'walkover',
      'cancelled',
    ]);
    expect(byName.get('tournament_status')).toEqual([
      'draft',
      'entry_open',
      'drawing',
      'group_stage',
      'knockout',
      'finished',
    ]);
  });

  it('公開スラッグは8文字未満を拒否する（設計書 14）', async () => {
    const store = await db.query<{ id: string }>(
      `insert into stores (name) values ('テスト店') returning id`,
    );
    const storeId = store[0]?.id;
    const message = await db.failure(
      `insert into tournaments (store_id, name, event_date, public_slug, entry_mode, pin_hash, screen_token)
       values ($1, '短すぎ', '2026-12-05', 'short', 'admin_entry', 'x', 'y')`,
      [storeId],
    );
    expect(message).toMatch(/public_slug/);
  });
});
