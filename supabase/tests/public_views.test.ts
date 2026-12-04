import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDb, PRIVATE_COLUMNS, PUBLIC_VIEWS, type Db } from './helpers';

let db: Db;

/** 大会ステータスごとに1大会ずつ、同じ構成のデータを入れる */
const statuses = ['draft', 'entry_open', 'drawing', 'group_stage', 'knockout', 'finished'] as const;
/** 競技データが見えてよいステータス（承認済みの公開マトリクス） */
const competitionVisible = new Set(['group_stage', 'knockout', 'finished']);

beforeAll(async () => {
  db = await createDb();
  await db.exec(`insert into stores (id, name) values ('10000000-0000-4000-8000-000000000001', '店舗')`);

  for (const [index, status] of statuses.entries()) {
    const n = index + 1;
    await db.exec(`
      insert into tournaments (id, store_id, name, event_date, public_slug, entry_mode, pin_hash, screen_token, status)
      values ('20000000-0000-4000-8000-00000000000${n}', '10000000-0000-4000-8000-000000000001',
              '${status}の大会', '2026-12-05', 'slug000${n}', 'admin_entry', 'PIN_HASH', 'SCREEN_TOKEN', '${status}');

      insert into teams (id, tournament_id, entry_no, name, private_note, edit_token_hash)
      values ('30000000-0000-4000-8000-00000000000${n}', '20000000-0000-4000-8000-00000000000${n}',
              1, 'チーム1', '非公開メモ', 'EDIT_TOKEN');

      insert into players (team_id, position, name)
      values ('30000000-0000-4000-8000-00000000000${n}', 1, '選手1');

      insert into stages (id, tournament_id, kind, seq, match_format, config)
      values ('40000000-0000-4000-8000-00000000000${n}', '20000000-0000-4000-8000-00000000000${n}',
              'round_robin', 1, '{"type":"first_to","legs":2}', '{}');

      insert into groups (id, stage_id, name, seq, matches_per_team, pair_seed)
      values ('50000000-0000-4000-8000-00000000000${n}', '40000000-0000-4000-8000-00000000000${n}', 'A', 1, 3, 1);

      insert into group_teams (group_id, stage_id, team_id, seat)
      values ('50000000-0000-4000-8000-00000000000${n}', '40000000-0000-4000-8000-00000000000${n}',
              '30000000-0000-4000-8000-00000000000${n}', 0);

      insert into boards (id, tournament_id, name, seq)
      values ('60000000-0000-4000-8000-00000000000${n}', '20000000-0000-4000-8000-00000000000${n}', '1番台', 1);

      insert into matches (id, tournament_id, stage_id, group_id, round_no, seq_no, team_a_id)
      values ('70000000-0000-4000-8000-00000000000${n}', '20000000-0000-4000-8000-00000000000${n}',
              '40000000-0000-4000-8000-00000000000${n}', '50000000-0000-4000-8000-00000000000${n}',
              1, 1, '30000000-0000-4000-8000-00000000000${n}');

      insert into rank_overrides (id, group_id, method, basis_hash, decided_by)
      values ('80000000-0000-4000-8000-00000000000${n}', '50000000-0000-4000-8000-00000000000${n}',
              'lottery', 'BASIS_HASH', null);
      insert into rank_override_items (rank_override_id, position, team_id)
      values ('80000000-0000-4000-8000-00000000000${n}', 0, '30000000-0000-4000-8000-00000000000${n}');
    `);
  }
});

afterAll(async () => {
  await db?.close();
});

describe('公開ビューの列（設計書 12.5）', () => {
  it('非公開列はどのビューにも存在しない', async () => {
    const rows = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
       where table_schema = 'public' and table_name like 'public\\_%'`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(PRIVATE_COLUMNS as readonly string[], `${row.table_name}.${row.column_name}`).not.toContain(
        row.column_name,
      );
    }
  });

  it('9つの公開ビューがすべて存在し、anon が SELECT できる', async () => {
    const rows = await db.query<{ table_name: string }>(
      `select table_name from information_schema.views
       where table_schema = 'public' order by table_name`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([...PUBLIC_VIEWS].sort());

    await db.as('anon');
    for (const view of PUBLIC_VIEWS) {
      const message = await db.failure(`select * from ${view} limit 1`);
      expect(message, view).toBeNull();
    }
    await db.asOwner();
  });

  it('ビューは security_invoker = false で作られている', async () => {
    const rows = await db.query<{ relname: string; reloptions: string[] | null }>(
      `select c.relname, c.reloptions from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' order by relname`,
    );
    for (const row of rows) {
      expect(row.reloptions ?? [], row.relname).toContain('security_invoker=false');
    }
  });
});

describe('公開範囲（状態ごと）', () => {
  it('draft の大会は public_tournaments に出ない', async () => {
    await db.as('anon');
    const rows = await db.query<{ status: string }>(
      `select status from public_tournaments order by status`,
    );
    expect(rows.map((r) => r.status)).not.toContain('draft');
    expect(rows).toHaveLength(statuses.length - 1);
    await db.asOwner();
  });

  it('競技データは group_stage / knockout / finished の大会だけ見える', async () => {
    await db.as('anon');
    const expected = statuses.filter((s) => competitionVisible.has(s)).length;

    for (const view of ['public_teams', 'public_stages', 'public_groups', 'public_boards', 'public_matches']) {
      const rows = await db.query<{ count: number }>(`select count(*)::int as count from ${view}`);
      expect(rows[0]?.count, view).toBe(expected);
    }
    // 子テーブル経由のビューも同じ件数になる
    for (const view of ['public_players', 'public_group_teams', 'public_rank_overrides']) {
      const rows = await db.query<{ count: number }>(`select count(*)::int as count from ${view}`);
      expect(rows[0]?.count, view).toBe(expected);
    }
    await db.asOwner();
  });

  it('entry_open と drawing の大会の競技データは1件も見えない', async () => {
    await db.as('anon');
    for (const status of ['entry_open', 'drawing']) {
      const rows = await db.query<{ count: number }>(
        `select count(*)::int as count from public_matches m
         join public_tournaments t on t.id = m.tournament_id where t.status = $1`,
        [status],
      );
      expect(rows[0]?.count, status).toBe(0);
    }
    await db.asOwner();
  });
});
