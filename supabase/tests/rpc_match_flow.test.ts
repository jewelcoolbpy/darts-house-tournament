import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDb, type Db } from './helpers';
import { ids, matchRow, seedFixture } from './fixture';

let db: Db;

beforeEach(async () => {
  db = await createDb();
  await seedFixture(db);
  await db.exec(`delete from realtime.messages`);
});

afterEach(async () => {
  await db?.close();
});

async function call<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return db.query<T>(sql, params);
}

async function logs(matchId: string): Promise<{ action: string; actor_type: string }[]> {
  return db.query(`select action, actor_type from result_logs where match_id = $1 order by id`, [matchId]);
}

describe('submit_match_result（設計書 13.2）', () => {
  it('結果を確定し、勝者・完了時刻・version を更新してボードを解放する', async () => {
    await call(`select call_match($1, $2, 0, 'staff', 'u1')`, [ids.rrMatch(1), ids.board(1)]);
    await call(`select start_match($1, 1, 'player', '${ids.team(1)}')`, [ids.rrMatch(1)]);

    // `select (f()).*` は列ごとに関数を評価してしまうため `select * from f()` を使う
    const result = await call<{ status: string; winner_team_id: string; version: number }>(
      `select * from submit_match_result($1, 2, 1, 2, 'player', $2)`,
      [ids.rrMatch(1), ids.team(1)],
    );
    expect(result[0]?.status).toBe('completed');
    expect(result[0]?.winner_team_id).toBe(ids.team(1));

    const row = await matchRow(db, ids.rrMatch(1));
    expect(row['legs_a']).toBe(2);
    expect(row['legs_b']).toBe(1);
    expect(row['board_id']).toBeNull();
    expect(row['completed_at']).not.toBeNull();
    expect(row['version']).toBe(3);

    expect(await logs(ids.rrMatch(1))).toEqual([
      { action: 'call', actor_type: 'staff' },
      { action: 'start', actor_type: 'player' },
      { action: 'submit', actor_type: 'player' },
    ]);
  });

  it('version が古ければ CONFLICT（同時入力の後着）', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'player', $2)`, [ids.rrMatch(1), ids.team(1)]);
    const message = await db.failure(`select submit_match_result($1, 2, 1, 0, 'player', $2)`, [
      ids.rrMatch(1),
      ids.team(2),
    ]);
    expect(message).toMatch(/CONFLICT/);
  });

  it('参加者は確定済みの試合を上書きできない（F-504）', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'player', $2)`, [ids.rrMatch(1), ids.team(1)]);
    const row = await matchRow(db, ids.rrMatch(1));
    const message = await db.failure(`select submit_match_result($1, 0, 2, $2, 'player', $3)`, [
      ids.rrMatch(1),
      row['version'],
      ids.team(2),
    ]);
    expect(message).toMatch(/CONFLICT/);
  });

  it('スコアが形式に合わなければ INVALID_SCORE（2LEG先取で 2-2）', async () => {
    const message = await db.failure(`select submit_match_result($1, 2, 2, 0, 'staff', 'u1')`, [
      ids.rrMatch(1),
    ]);
    expect(message).toMatch(/INVALID_SCORE/);
  });

  it('チームが未確定の試合には入力できない', async () => {
    const message = await db.failure(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.final]);
    expect(message).toMatch(/INVALID_TRANSITION/);
  });

  it('勝者は次の試合へ、敗者は3位決定戦へ入る（8.5）', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf1]);
    await call(`select submit_match_result($1, 0, 2, 0, 'staff', 'u1')`, [ids.sf2]);

    const final = await matchRow(db, ids.final);
    expect(final['team_a_id']).toBe(ids.team(1));
    expect(final['team_b_id']).toBe(ids.team(4));

    const third = await matchRow(db, ids.third);
    expect(third['team_a_id']).toBe(ids.team(2));
    expect(third['team_b_id']).toBe(ids.team(3));
  });

  it('次の試合が進行中なら LOCKED', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf1]);
    await call(`select submit_match_result($1, 0, 2, 0, 'staff', 'u1')`, [ids.sf2]);
    const final = await matchRow(db, ids.final);
    await call(`select call_match($1, $2, $3, 'staff', 'u1')`, [ids.final, ids.board(1), final['version']]);
    const called = await matchRow(db, ids.final);
    await call(`select start_match($1, $2, 'staff', 'u1')`, [ids.final, called['version']]);

    const sf1 = await matchRow(db, ids.sf1);
    const message = await db.failure(`select correct_result($1, 0, 2, $2, 'u1')`, [
      ids.sf1,
      sf1['version'],
    ]);
    expect(message).toMatch(/LOCKED/);
  });

  it('決勝ステージが全部終わると大会が finished になる', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf1]);
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf2]);
    const third = await matchRow(db, ids.third);
    await call(`select submit_match_result($1, 2, 0, $2, 'staff', 'u1')`, [ids.third, third['version']]);

    let tournament = await call<{ status: string }>(`select status from tournaments where id = $1`, [
      ids.tournament,
    ]);
    expect(tournament[0]?.status).toBe('group_stage');

    const final = await matchRow(db, ids.final);
    await call(`select submit_match_result($1, 2, 1, $2, 'staff', 'u1')`, [ids.final, final['version']]);

    tournament = await call<{ status: string }>(`select status from tournaments where id = $1`, [
      ids.tournament,
    ]);
    expect(tournament[0]?.status).toBe('finished');
  });

  it('結果確定が Broadcast に乗る', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'player', $2)`, [ids.rrMatch(1), ids.team(1)]);
    const rows = await db.query<{ payload: Record<string, unknown> }>(
      `select payload from realtime.messages order by id`,
    );
    expect(rows.some((r) => r.payload['table'] === 'matches' && r.payload['id'] === ids.rrMatch(1))).toBe(true);
  });
});

describe('呼び出しと開始（9.4 / 9.5）', () => {
  it('pending → called → in_progress の順でしか進めない', async () => {
    const bad = await db.failure(`select start_match($1, 0, 'player', $2)`, [ids.rrMatch(1), ids.team(1)]);
    expect(bad).toMatch(/INVALID_TRANSITION/);

    await call(`select call_match($1, $2, 0, 'staff', 'u1')`, [ids.rrMatch(1), ids.board(1)]);
    const called = await matchRow(db, ids.rrMatch(1));
    expect(called['status']).toBe('called');
    expect(called['board_id']).toBe(ids.board(1));
    expect(called['called_at']).not.toBeNull();

    await call(`select start_match($1, 1, 'player', $2)`, [ids.rrMatch(1), ids.team(1)]);
    expect((await matchRow(db, ids.rrMatch(1)))['status']).toBe('in_progress');
  });

  it('使用中のボードには呼べない（BOARD_BUSY）', async () => {
    await call(`select call_match($1, $2, 0, 'staff', 'u1')`, [ids.rrMatch(1), ids.board(1)]);
    const message = await db.failure(`select call_match($1, $2, 0, 'staff', 'u1')`, [
      ids.rrMatch(2),
      ids.board(1),
    ]);
    expect(message).toMatch(/BOARD_BUSY/);
  });

  it('停止中のボードには呼べない（BOARD_UNAVAILABLE）', async () => {
    const message = await db.failure(`select call_match($1, $2, 0, 'staff', 'u1')`, [
      ids.rrMatch(1),
      ids.board(3),
    ]);
    expect(message).toMatch(/BOARD_UNAVAILABLE/);
  });

  it('同じチームを2つの試合に同時に呼べない（TEAM_BUSY）', async () => {
    await call(`select call_match($1, $2, 0, 'staff', 'u1')`, [ids.sf1, ids.board(1)]);
    const message = await db.failure(`select call_match($1, $2, 0, 'staff', 'u1')`, [
      ids.rrMatch(1),
      ids.board(2),
    ]);
    expect(message).toMatch(/TEAM_BUSY/);
  });

  it('呼び出しを取り消すとボードが空く', async () => {
    await call(`select call_match($1, $2, 0, 'staff', 'u1')`, [ids.rrMatch(1), ids.board(1)]);
    await call(`select uncall_match($1, 1, 'staff', 'u1')`, [ids.rrMatch(1)]);
    const row = await matchRow(db, ids.rrMatch(1));
    expect(row['status']).toBe('pending');
    expect(row['board_id']).toBeNull();
    expect(row['called_at']).toBeNull();
  });
});

describe('修正と取消（F-803 / 8.5）', () => {
  it('修正すると勝者が差し替わり、次の試合の枠も入れ替わる', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf1]);
    expect((await matchRow(db, ids.final))['team_a_id']).toBe(ids.team(1));
    expect((await matchRow(db, ids.third))['team_a_id']).toBe(ids.team(2));

    const sf1 = await matchRow(db, ids.sf1);
    await call(`select correct_result($1, 0, 2, $2, 'u1')`, [ids.sf1, sf1['version']]);

    expect((await matchRow(db, ids.sf1))['winner_team_id']).toBe(ids.team(2));
    expect((await matchRow(db, ids.final))['team_a_id']).toBe(ids.team(2));
    expect((await matchRow(db, ids.third))['team_a_id']).toBe(ids.team(1));
    expect((await logs(ids.sf1)).map((l) => l.action)).toEqual(['submit', 'correct']);
  });

  it('取消すと pending に戻り、次の試合の枠が空く', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf1]);
    const sf1 = await matchRow(db, ids.sf1);
    await call(`select cancel_result($1, $2, 'u1')`, [ids.sf1, sf1['version']]);

    const row = await matchRow(db, ids.sf1);
    expect(row['status']).toBe('pending');
    expect(row['legs_a']).toBeNull();
    expect(row['winner_team_id']).toBeNull();
    expect(row['completed_at']).toBeNull();
    expect((await matchRow(db, ids.final))['team_a_id']).toBeNull();
  });

  it('完了した大会の決勝を取り消すと finished が解除される', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf1]);
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf2]);
    const third = await matchRow(db, ids.third);
    await call(`select submit_match_result($1, 2, 0, $2, 'staff', 'u1')`, [ids.third, third['version']]);
    const final = await matchRow(db, ids.final);
    await call(`select submit_match_result($1, 2, 0, $2, 'staff', 'u1')`, [ids.final, final['version']]);

    const after = await matchRow(db, ids.final);
    await call(`select cancel_result($1, $2, 'u1')`, [ids.final, after['version']]);

    const tournament = await db.query<{ status: string }>(
      `select status from tournaments where id = $1`,
      [ids.tournament],
    );
    expect(tournament[0]?.status).toBe('knockout');
  });

  it('未確定の試合は修正できない', async () => {
    const message = await db.failure(`select correct_result($1, 2, 0, 0, 'u1')`, [ids.rrMatch(1)]);
    expect(message).toMatch(/INVALID_TRANSITION/);
  });
});

describe('棄権（F-806）', () => {
  it('walkover_loss は未消化試合を 0-先取数の不戦敗にする', async () => {
    const rows = await call<{ id: string }>(`select id from withdraw_team($1, 'walkover_loss', 'u1')`, [
      ids.team(1),
    ]);
    expect(rows.length).toBeGreaterThan(0);

    const rr = await matchRow(db, ids.rrMatch(1));
    expect(rr['status']).toBe('walkover');
    expect(rr['legs_a']).toBe(0);
    expect(rr['legs_b']).toBe(2);
    expect(rr['winner_team_id']).toBe(ids.team(2));

    const team = await db.query<{ withdrawn_at: string | null }>(
      `select withdrawn_at from teams where id = $1`,
      [ids.team(1)],
    );
    expect(team[0]?.withdrawn_at).not.toBeNull();

    // 決勝の準決勝も不戦敗になり、相手が次へ進む
    expect((await matchRow(db, ids.sf1))['winner_team_id']).toBe(ids.team(2));
    expect((await matchRow(db, ids.final))['team_a_id']).toBe(ids.team(2));
  });

  it('void は未消化試合を取消にして順位計算から外す', async () => {
    await call(`select withdraw_team($1, 'void', 'u1')`, [ids.team(1)]);
    const rr = await matchRow(db, ids.rrMatch(1));
    expect(rr['status']).toBe('cancelled');
    expect(rr['legs_a']).toBeNull();
    expect(rr['winner_team_id']).toBeNull();
  });

  it('確定済みの試合は棄権処理で書き換えない', async () => {
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.rrMatch(1)]);
    await call(`select withdraw_team($1, 'walkover_loss', 'u1')`, [ids.team(1)]);
    const rr = await matchRow(db, ids.rrMatch(1));
    expect(rr['status']).toBe('completed');
    expect(rr['legs_a']).toBe(2);
  });

  it('棄権で後続戦に送られたチームの試合も終端状態になる', async () => {
    // チーム1が棄権 → 準決勝1はチーム2の不戦勝、敗者（棄権したチーム1）が3位決定戦へ入る。
    // その後もう一方の準決勝が終わって3位決定戦の相手が決まったら、3位決定戦も決着しなければならない
    await call(`select withdraw_team($1, 'walkover_loss', 'u1')`, [ids.team(1)]);
    expect((await matchRow(db, ids.third))['team_a_id']).toBe(ids.team(1));

    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf2]);

    const third = await matchRow(db, ids.third);
    expect(third['team_b_id']).toBe(ids.team(4));
    expect(['walkover', 'completed', 'cancelled']).toContain(third['status']);
    expect(third['winner_team_id']).toBe(ids.team(4));
  });

  it('棄権したチームの未消化試合が残らない', async () => {
    await call(`select withdraw_team($1, 'walkover_loss', 'u1')`, [ids.team(1)]);
    await call(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [ids.sf2]);

    const rows = await db.query<{ count: number }>(
      `select count(*)::int as count from matches
       where (team_a_id = $1 or team_b_id = $1)
         and status not in ('completed', 'walkover', 'cancelled')`,
      [ids.team(1)],
    );
    expect(rows[0]?.count).toBe(0);
  });

  it('二重の棄権は CONFLICT', async () => {
    await call(`select withdraw_team($1, 'void', 'u1')`, [ids.team(1)]);
    const message = await db.failure(`select withdraw_team($1, 'void', 'u1')`, [ids.team(1)]);
    expect(message).toMatch(/CONFLICT/);
  });
});

describe('RPC の実行権限（12.5）', () => {
  const rpcs = [
    'call_match(uuid, uuid, int, text, text)',
    'uncall_match(uuid, int, text, text)',
    'start_match(uuid, int, text, text)',
    'submit_match_result(uuid, int, int, int, text, text)',
    'correct_result(uuid, int, int, int, text)',
    'cancel_result(uuid, int, text)',
    'withdraw_team(uuid, text, text)',
  ];

  it('anon と authenticated は実行権限を持たない', async () => {
    for (const rpc of rpcs) {
      const rows = await db.query<{ anon: boolean; authed: boolean; service: boolean }>(
        `select has_function_privilege('anon', $1, 'EXECUTE') as anon,
                has_function_privilege('authenticated', $1, 'EXECUTE') as authed,
                has_function_privilege('service_role', $1, 'EXECUTE') as service`,
        [rpc],
      );
      expect(rows[0], rpc).toEqual({ anon: false, authed: false, service: true });
    }
  });

  it('anon が実際に呼ぶと permission denied', async () => {
    await db.as('anon');
    const message = await db.failure(`select submit_match_result($1, 2, 0, 0, 'player', 'x')`, [
      ids.rrMatch(1),
    ]);
    expect(message).toMatch(/permission denied/i);
    await db.asOwner();
  });

  it('service_role は呼べる', async () => {
    await db.as('service_role');
    const message = await db.failure(`select submit_match_result($1, 2, 0, 0, 'staff', 'u1')`, [
      ids.rrMatch(1),
    ]);
    expect(message).toBeNull();
    await db.asOwner();
  });
});
