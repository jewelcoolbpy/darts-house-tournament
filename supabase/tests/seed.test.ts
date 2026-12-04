import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDb, type Db } from './helpers';

let db: Db;

beforeAll(async () => {
  db = await createDb({ seed: true });
});

afterAll(async () => {
  await db?.close();
});

describe('seed.sql（設計書 11.3）', () => {
  it('28チーム・4組の進行中の大会がある', async () => {
    const rows = await db.query<{ teams: number; groups: number; matches: number; status: string }>(
      `select
         (select count(*)::int from teams where tournament_id = t.id) as teams,
         (select count(*)::int from groups g join stages s on s.id = g.stage_id where s.tournament_id = t.id) as groups,
         (select count(*)::int from matches where tournament_id = t.id) as matches,
         t.status
       from tournaments t where t.public_slug = 'dec-house-28'`,
    );
    expect(rows[0]?.teams).toBe(28);
    expect(rows[0]?.groups).toBe(4);
    // 7チーム×各4試合 = 14試合/組 × 4組
    expect(rows[0]?.matches).toBe(56);
    expect(rows[0]?.status).toBe('group_stage');
  });

  it('グループは 7,7,7,7 に分かれ、各チームちょうど4試合', async () => {
    const sizes = await db.query<{ size: number }>(
      `select count(*)::int as size
       from group_teams gt
       join stages s on s.id = gt.stage_id
       join tournaments t on t.id = s.tournament_id
       where t.public_slug = 'dec-house-28'
       group by gt.group_id order by size`,
    );
    expect(sizes.map((s) => s.size)).toEqual([7, 7, 7, 7]);

    const counts = await db.query<{ cnt: number }>(
      `select count(*)::int as cnt
       from matches m
       join tournaments t on t.id = m.tournament_id
       cross join lateral (values (m.team_a_id), (m.team_b_id)) as x(team_id)
       where t.public_slug = 'dec-house-28'
       group by x.team_id`,
    );
    expect(counts).toHaveLength(28);
    expect(new Set(counts.map((c) => c.cnt))).toEqual(new Set([4]));
  });

  it('draft の大会があり、公開ビューには出ない', async () => {
    const rows = await db.query<{ status: string }>(
      `select status from tournaments where public_slug = 'jan-house-draft'`,
    );
    expect(rows[0]?.status).toBe('draft');

    await db.as('anon');
    const visible = await db.query<{ count: number }>(
      `select count(*)::int as count from public_tournaments where public_slug = 'jan-house-draft'`,
    );
    expect(visible[0]?.count).toBe(0);
    await db.asOwner();
  });

  it('完了済みの大会は finished で、決勝の全試合が終わっている', async () => {
    const rows = await db.query<{ status: string }>(
      `select status from tournaments where public_slug = 'nov-house-done'`,
    );
    expect(rows[0]?.status).toBe('finished');

    const open = await db.query<{ count: number }>(
      `select count(*)::int as count
       from matches m
       join stages s on s.id = m.stage_id
       join tournaments t on t.id = s.tournament_id
       where t.public_slug = 'nov-house-done'
         and s.kind = 'single_elimination'
         and m.status not in ('completed', 'walkover', 'cancelled')`,
    );
    expect(open[0]?.count).toBe(0);
  });

  it('結果が入った試合は RPC 経由なので version とログが整合している', async () => {
    const rows = await db.query<{ seq_no: number; version: number; logs: number }>(
      `select m.seq_no, m.version,
              (select count(*)::int from result_logs rl where rl.match_id = m.id) as logs
       from matches m
       join tournaments t on t.id = m.tournament_id
       where t.public_slug = 'dec-house-28' and m.status = 'completed'
       order by m.seq_no`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.version, `seq ${row.seq_no}`).toBeGreaterThanOrEqual(1);
      expect(row.logs, `seq ${row.seq_no}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('勝者はすべて対戦した2チームのどちらか', async () => {
    const rows = await db.query<{ count: number }>(
      `select count(*)::int as count from matches
       where winner_team_id is not null
         and winner_team_id not in (coalesce(team_a_id, winner_team_id), coalesce(team_b_id, winner_team_id))`,
    );
    expect(rows[0]?.count).toBe(0);
  });

  it('決勝の勝ち上がりが正しくつながっている', async () => {
    const rows = await db.query<{ count: number }>(
      `select count(*)::int as count
       from matches m
       join matches n on n.id = m.next_match_id
       where m.winner_team_id is not null
         and ((m.next_slot = 'a' and n.team_a_id is distinct from m.winner_team_id)
           or (m.next_slot = 'b' and n.team_b_id is distinct from m.winner_team_id))`,
    );
    expect(rows[0]?.count).toBe(0);
  });

  it('通し番号は大会ごとに連番', async () => {
    const rows = await db.query<{ slug: string; min: number; max: number; count: number }>(
      `select t.public_slug as slug, min(m.seq_no)::int as min, max(m.seq_no)::int as max,
              count(*)::int as count
       from matches m join tournaments t on t.id = m.tournament_id
       group by t.public_slug order by t.public_slug`,
    );
    for (const row of rows) {
      expect(row.min, row.slug).toBe(1);
      expect(row.max, row.slug).toBe(row.count);
    }
  });
});
