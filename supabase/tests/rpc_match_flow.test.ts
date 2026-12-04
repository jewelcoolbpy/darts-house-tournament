import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDb, type Db } from './helpers';
import { ids, matchRow, mintToken, seedFixture } from './fixture';

let db: Db;

beforeEach(async () => {
  db = await createDb();
  await seedFixture(db);
  await db.exec(`delete from realtime.messages`);
});

afterEach(async () => {
  await db?.close();
});

/** スタッフ（店舗所属）として RPC を呼ぶ。auth.uid を所属ユーザーに設定し authenticated で実行 */
async function staff<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.as('authenticated', ids.staff);
  try {
    return await db.query<T>(sql, params);
  } finally {
    await db.asOwner();
  }
}

/** スタッフとしての失敗を期待 */
async function staffFailure(sql: string, params: unknown[] = []): Promise<string | null> {
  await db.as('authenticated', ids.staff);
  try {
    return await db.failure(sql, params);
  } finally {
    await db.asOwner();
  }
}

/** 参加者（anon＋トークン）として RPC を呼ぶ */
async function player<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  await db.as('anon');
  try {
    return await db.query<T>(sql, params);
  } finally {
    await db.asOwner();
  }
}

async function playerFailure(sql: string, params: unknown[] = []): Promise<string | null> {
  await db.as('anon');
  try {
    return await db.failure(sql, params);
  } finally {
    await db.asOwner();
  }
}

async function logs(matchId: string): Promise<{ action: string; actor_type: string }[]> {
  return db.query(`select action, actor_type from result_logs where match_id = $1 order by id`, [
    matchId,
  ]);
}

describe('submit_match_result（設計書 13.2）', () => {
  it('スタッフが結果を確定し、勝者・完了時刻・version を更新してボードを解放する', async () => {
    await staff(`select call_match($1, $2, 0)`, [ids.rrMatch(1), ids.board(1)]);
    await staff(`select start_match($1, 1)`, [ids.rrMatch(1)]);

    const result = await staff<{ submit_match_result: { ok: boolean; data: Record<string, unknown> } }>(
      `select submit_match_result($1, 2, 1, 2) as submit_match_result`,
      [ids.rrMatch(1)],
    );
    expect(result[0]?.submit_match_result.ok).toBe(true);

    const row = await matchRow(db, ids.rrMatch(1));
    expect(row['status']).toBe('completed');
    expect(row['winner_team_id']).toBe(ids.team(1));
    expect(row['legs_a']).toBe(2);
    expect(row['board_id']).toBeNull();
    expect(row['completed_at']).not.toBeNull();
    expect(row['version']).toBe(3);

    expect(await logs(ids.rrMatch(1))).toEqual([
      { action: 'call', actor_type: 'staff' },
      { action: 'start', actor_type: 'staff' },
      { action: 'submit', actor_type: 'staff' },
    ]);
  });

  it('参加者はトークンで自分の試合を確定できる（actor=player）', async () => {
    const token = await mintToken(db, { teamId: ids.team(1) });
    const result = await player<{ r: { ok: boolean } }>(
      `select submit_match_result($1, 2, 0, 0, $2) as r`,
      [ids.rrMatch(1), token],
    );
    expect(result[0]?.r.ok).toBe(true);
    const row = await matchRow(db, ids.rrMatch(1));
    expect(row['winner_team_id']).toBe(ids.team(1));
    expect((await logs(ids.rrMatch(1))).at(-1)).toEqual({ action: 'submit', actor_type: 'player' });
  });

  it('version が古ければ CONFLICT（同時入力の後着）', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.rrMatch(1)]);
    const message = await staffFailure(`select submit_match_result($1, 2, 1, 0)`, [ids.rrMatch(1)]);
    expect(message).toMatch(/CONFLICT/);
  });

  it('参加者は確定済みの試合を上書きできない（F-504）', async () => {
    const token = await mintToken(db, { teamId: ids.team(1) });
    await player(`select submit_match_result($1, 2, 0, 0, $2)`, [ids.rrMatch(1), token]);
    const row = await matchRow(db, ids.rrMatch(1));
    const message = await playerFailure(`select submit_match_result($1, 0, 2, $2, $3)`, [
      ids.rrMatch(1),
      row['version'],
      token,
    ]);
    expect(message).toMatch(/CONFLICT/);
  });

  it('スコアが形式に合わなければ INVALID_SCORE（2LEG先取で 2-2）', async () => {
    const message = await staffFailure(`select submit_match_result($1, 2, 2, 0)`, [ids.rrMatch(1)]);
    expect(message).toMatch(/INVALID_SCORE/);
  });

  it('勝者は次の試合へ、敗者は3位決定戦へ入る（8.5）', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf1]);
    await staff(`select submit_match_result($1, 0, 2, 0)`, [ids.sf2]);
    const final = await matchRow(db, ids.final);
    expect(final['team_a_id']).toBe(ids.team(1));
    expect(final['team_b_id']).toBe(ids.team(4));
    const third = await matchRow(db, ids.third);
    expect(third['team_a_id']).toBe(ids.team(2));
    expect(third['team_b_id']).toBe(ids.team(3));
  });

  it('次の試合が進行中なら LOCKED', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf1]);
    await staff(`select submit_match_result($1, 0, 2, 0)`, [ids.sf2]);
    const final = await matchRow(db, ids.final);
    await staff(`select call_match($1, $2, $3)`, [ids.final, ids.board(1), final['version']]);
    const called = await matchRow(db, ids.final);
    await staff(`select start_match($1, $2)`, [ids.final, called['version']]);
    const sf1 = await matchRow(db, ids.sf1);
    const message = await staffFailure(`select correct_result($1, 0, 2, $2)`, [ids.sf1, sf1['version']]);
    expect(message).toMatch(/LOCKED/);
  });

  it('決勝ステージが全部終わると大会が finished になる', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf1]);
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf2]);
    const third = await matchRow(db, ids.third);
    await staff(`select submit_match_result($1, 2, 0, $2)`, [ids.third, third['version']]);
    let tournament = await db.query<{ status: string }>(`select status from tournaments where id = $1`, [
      ids.tournament,
    ]);
    expect(tournament[0]?.status).toBe('group_stage');
    const final = await matchRow(db, ids.final);
    await staff(`select submit_match_result($1, 2, 1, $2)`, [ids.final, final['version']]);
    tournament = await db.query<{ status: string }>(`select status from tournaments where id = $1`, [
      ids.tournament,
    ]);
    expect(tournament[0]?.status).toBe('finished');
  });

  it('結果確定が Broadcast に乗る', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.rrMatch(1)]);
    const rows = await db.query<{ payload: Record<string, unknown> }>(
      `select payload from realtime.messages order by id`,
    );
    expect(rows.some((r) => r.payload['table'] === 'matches' && r.payload['id'] === ids.rrMatch(1))).toBe(
      true,
    );
  });
});

describe('呼び出しと開始（9.4 / 9.5）', () => {
  it('pending → called → in_progress の順でしか進めない', async () => {
    const bad = await staffFailure(`select start_match($1, 0)`, [ids.rrMatch(1)]);
    expect(bad).toMatch(/INVALID_TRANSITION/);

    await staff(`select call_match($1, $2, 0)`, [ids.rrMatch(1), ids.board(1)]);
    const called = await matchRow(db, ids.rrMatch(1));
    expect(called['status']).toBe('called');
    expect(called['board_id']).toBe(ids.board(1));

    await staff(`select start_match($1, 1)`, [ids.rrMatch(1)]);
    expect((await matchRow(db, ids.rrMatch(1)))['status']).toBe('in_progress');
  });

  it('使用中のボードには呼べない（BOARD_BUSY）', async () => {
    await staff(`select call_match($1, $2, 0)`, [ids.rrMatch(1), ids.board(1)]);
    const message = await staffFailure(`select call_match($1, $2, 0)`, [ids.rrMatch(2), ids.board(1)]);
    expect(message).toMatch(/BOARD_BUSY/);
  });

  it('停止中のボードには呼べない（BOARD_UNAVAILABLE）', async () => {
    const message = await staffFailure(`select call_match($1, $2, 0)`, [ids.rrMatch(1), ids.board(3)]);
    expect(message).toMatch(/BOARD_UNAVAILABLE/);
  });

  it('同じチームを2つの試合に同時に呼べない（TEAM_BUSY）', async () => {
    await staff(`select call_match($1, $2, 0)`, [ids.sf1, ids.board(1)]);
    const message = await staffFailure(`select call_match($1, $2, 0)`, [ids.rrMatch(1), ids.board(2)]);
    expect(message).toMatch(/TEAM_BUSY/);
  });

  it('呼び出しを取り消すとボードが空く', async () => {
    await staff(`select call_match($1, $2, 0)`, [ids.rrMatch(1), ids.board(1)]);
    await staff(`select uncall_match($1, 1)`, [ids.rrMatch(1)]);
    const row = await matchRow(db, ids.rrMatch(1));
    expect(row['status']).toBe('pending');
    expect(row['board_id']).toBeNull();
  });
});

describe('修正と取消（F-803 / 8.5）', () => {
  it('修正すると勝者が差し替わり、次の試合の枠も入れ替わる', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf1]);
    expect((await matchRow(db, ids.final))['team_a_id']).toBe(ids.team(1));

    const sf1 = await matchRow(db, ids.sf1);
    await staff(`select correct_result($1, 0, 2, $2)`, [ids.sf1, sf1['version']]);
    expect((await matchRow(db, ids.sf1))['winner_team_id']).toBe(ids.team(2));
    expect((await matchRow(db, ids.final))['team_a_id']).toBe(ids.team(2));
    expect((await matchRow(db, ids.third))['team_a_id']).toBe(ids.team(1));
    expect((await logs(ids.sf1)).map((l) => l.action)).toEqual(['submit', 'correct']);
  });

  it('取消すと pending に戻り、次の試合の枠が空く', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf1]);
    const sf1 = await matchRow(db, ids.sf1);
    await staff(`select cancel_result($1, $2)`, [ids.sf1, sf1['version']]);
    const row = await matchRow(db, ids.sf1);
    expect(row['status']).toBe('pending');
    expect(row['legs_a']).toBeNull();
    expect((await matchRow(db, ids.final))['team_a_id']).toBeNull();
  });

  it('完了した大会の決勝を取り消すと finished が解除される', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf1]);
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf2]);
    const third = await matchRow(db, ids.third);
    await staff(`select submit_match_result($1, 2, 0, $2)`, [ids.third, third['version']]);
    const final = await matchRow(db, ids.final);
    await staff(`select submit_match_result($1, 2, 0, $2)`, [ids.final, final['version']]);
    const after = await matchRow(db, ids.final);
    await staff(`select cancel_result($1, $2)`, [ids.final, after['version']]);
    const tournament = await db.query<{ status: string }>(`select status from tournaments where id = $1`, [
      ids.tournament,
    ]);
    expect(tournament[0]?.status).toBe('knockout');
  });

  it('未確定の試合は修正できない', async () => {
    const message = await staffFailure(`select correct_result($1, 2, 0, 0)`, [ids.rrMatch(1)]);
    expect(message).toMatch(/INVALID_TRANSITION/);
  });
});

describe('棄権（F-806）', () => {
  it('walkover_loss は未消化試合を 0-先取数の不戦敗にする', async () => {
    const result = await staff<{ r: { ok: boolean } }>(`select withdraw_team($1, 'walkover_loss') as r`, [
      ids.team(1),
    ]);
    expect(result[0]?.r.ok).toBe(true);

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
    expect((await matchRow(db, ids.sf1))['winner_team_id']).toBe(ids.team(2));
    expect((await matchRow(db, ids.final))['team_a_id']).toBe(ids.team(2));
  });

  it('void は未消化試合を取消にして順位計算から外す', async () => {
    await staff(`select withdraw_team($1, 'void')`, [ids.team(1)]);
    const rr = await matchRow(db, ids.rrMatch(1));
    expect(rr['status']).toBe('cancelled');
    expect(rr['winner_team_id']).toBeNull();
  });

  it('確定済みの試合は棄権処理で書き換えない', async () => {
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.rrMatch(1)]);
    await staff(`select withdraw_team($1, 'walkover_loss')`, [ids.team(1)]);
    const rr = await matchRow(db, ids.rrMatch(1));
    expect(rr['status']).toBe('completed');
    expect(rr['legs_a']).toBe(2);
  });

  it('棄権で後続戦に送られたチームの試合も終端状態になる', async () => {
    await staff(`select withdraw_team($1, 'walkover_loss')`, [ids.team(1)]);
    expect((await matchRow(db, ids.third))['team_a_id']).toBe(ids.team(1));
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf2]);
    const third = await matchRow(db, ids.third);
    expect(third['team_b_id']).toBe(ids.team(4));
    expect(['walkover', 'completed', 'cancelled']).toContain(third['status']);
    expect(third['winner_team_id']).toBe(ids.team(4));
  });

  it('棄権したチームの未消化試合が残らない', async () => {
    await staff(`select withdraw_team($1, 'walkover_loss')`, [ids.team(1)]);
    await staff(`select submit_match_result($1, 2, 0, 0)`, [ids.sf2]);
    const rows = await db.query<{ count: number }>(
      `select count(*)::int as count from matches
       where (team_a_id = $1 or team_b_id = $1) and status not in ('completed', 'walkover', 'cancelled')`,
      [ids.team(1)],
    );
    expect(rows[0]?.count).toBe(0);
  });

  it('二重の棄権は CONFLICT', async () => {
    await staff(`select withdraw_team($1, 'void')`, [ids.team(1)]);
    const message = await staffFailure(`select withdraw_team($1, 'void')`, [ids.team(1)]);
    expect(message).toMatch(/CONFLICT/);
  });
});
