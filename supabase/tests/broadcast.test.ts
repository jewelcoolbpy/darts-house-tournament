import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDb, type Db } from './helpers';

let db: Db;

const storeId = '10000000-0000-4000-8000-0000000000aa';
const tournamentId = '20000000-0000-4000-8000-0000000000aa';
const stageId = '40000000-0000-4000-8000-0000000000aa';

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into stores (id, name) values ('${storeId}', '店舗');
    insert into tournaments (id, store_id, name, event_date, public_slug, entry_mode, pin_hash, screen_token, status)
    values ('${tournamentId}', '${storeId}', '大会', '2026-12-05', 'slugAAAA', 'admin_entry', 'h', 't', 'group_stage');
    insert into stages (id, tournament_id, kind, seq, match_format, config)
    values ('${stageId}', '${tournamentId}', 'round_robin', 1, '{"type":"first_to","legs":2}', '{}');
  `);
});

afterAll(async () => {
  await db?.close();
});

async function messages(): Promise<{ topic: string; event: string; payload: Record<string, unknown>; private: boolean }[]> {
  return db.query(`select topic, event, payload, private from realtime.messages order by id`);
}

describe('Broadcast トリガー（設計書 13.3）', () => {
  it('tournaments / teams / groups / matches の変更を大会トピックに配信する', async () => {
    await db.exec(`delete from realtime.messages`);
    await db.exec(`
      insert into teams (id, tournament_id, entry_no, name)
      values ('30000000-0000-4000-8000-0000000000aa', '${tournamentId}', 1, 'チーム1');
      insert into groups (id, stage_id, name, seq, matches_per_team, pair_seed)
      values ('50000000-0000-4000-8000-0000000000aa', '${stageId}', 'A', 1, 3, 1);
      insert into matches (id, tournament_id, stage_id, group_id, round_no, seq_no)
      values ('70000000-0000-4000-8000-0000000000aa', '${tournamentId}', '${stageId}',
              '50000000-0000-4000-8000-0000000000aa', 1, 1);
      update tournaments set notice = 'お知らせ' where id = '${tournamentId}';
    `);

    const rows = await messages();
    expect(rows.map((r) => r.payload['table'])).toEqual(['teams', 'groups', 'matches', 'tournaments']);
    for (const row of rows) {
      expect(row.topic).toBe(`tournament:${tournamentId}`);
      expect(row.event).toBe('change');
    }
  });

  it('payload はテーブル名・行ID・操作だけで、非公開列を含まない', async () => {
    await db.exec(`delete from realtime.messages`);
    await db.exec(`update teams set private_note = '秘密メモ' where tournament_id = '${tournamentId}'`);

    const rows = await messages();
    expect(rows).toHaveLength(1);
    const payload = rows[0]?.payload ?? {};
    expect(Object.keys(payload).sort()).toEqual(['id', 'op', 'table']);
    expect(JSON.stringify(payload)).not.toContain('秘密メモ');
    expect(payload['op']).toBe('UPDATE');
  });

  it('未認証の閲覧者が受信できるよう public チャンネルで送る', async () => {
    await db.exec(`delete from realtime.messages`);
    await db.exec(`update tournaments set notice = '2' where id = '${tournamentId}'`);
    const rows = await messages();
    expect(rows[0]?.private).toBe(false);
  });

  it('削除も配信される', async () => {
    await db.exec(`delete from realtime.messages`);
    await db.exec(`delete from matches where id = '70000000-0000-4000-8000-0000000000aa'`);
    const rows = await messages();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload['op']).toBe('DELETE');
  });

  it('配信に失敗しても元の更新は成功する', async () => {
    // realtime.send を失敗させる
    await db.exec(`
      create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language plpgsql as $$ begin raise exception 'realtime down'; end $$;
    `);
    const message = await db.failure(`update tournaments set notice = '壊れても更新される' where id = '${tournamentId}'`);
    expect(message).toBeNull();

    const rows = await db.query<{ notice: string }>(
      `select notice from tournaments where id = '${tournamentId}'`,
    );
    expect(rows[0]?.notice).toBe('壊れても更新される');
  });
});
