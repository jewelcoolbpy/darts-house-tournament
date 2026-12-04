import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDb, type Db } from './helpers';
import { ids, matchRow, mintExpiredToken, mintToken, seedFixture } from './fixture';

// 設計書 11.2 / 12.5：全RPCについて「呼べないはずの立場」からの呼び出しが拒否されることを網羅する。
// anon / 別店舗スタッフ / トークンなし / 期限切れトークン / 他チームのトークン。

let db: Db;

beforeEach(async () => {
  db = await createDb();
  await seedFixture(db);
});

afterEach(async () => {
  await db?.close();
});

/** 役割を切り替えて失敗メッセージを得る */
async function failAs(
  role: 'anon' | 'authenticated',
  sql: string,
  params: unknown[] = [],
  userId?: string,
): Promise<string | null> {
  await db.as(role, userId);
  try {
    return await db.failure(sql, params);
  } finally {
    await db.asOwner();
  }
}

describe('スタッフ専用RPCは参加者・別店舗から呼べない', () => {
  const staffRpcs: { name: string; sql: string; params: () => unknown[] }[] = [
    { name: 'call_match', sql: `select call_match($1, $2, 0)`, params: () => [ids.rrMatch(1), ids.board(1)] },
    { name: 'uncall_match', sql: `select uncall_match($1, 0)`, params: () => [ids.rrMatch(1)] },
    { name: 'correct_result', sql: `select correct_result($1, 2, 0, 0)`, params: () => [ids.rrMatch(1)] },
    { name: 'cancel_result', sql: `select cancel_result($1, 0)`, params: () => [ids.rrMatch(1)] },
    { name: 'withdraw_team', sql: `select withdraw_team($1, 'void')`, params: () => [ids.team(1)] },
  ];

  it('anon はスタッフ専用RPCを実行できない（permission denied）', async () => {
    for (const rpc of staffRpcs) {
      const message = await failAs('anon', rpc.sql, rpc.params());
      expect(message, rpc.name).toMatch(/permission denied/i);
    }
  });

  it('別店舗のスタッフは FORBIDDEN', async () => {
    for (const rpc of staffRpcs) {
      const message = await failAs('authenticated', rpc.sql, rpc.params(), ids.otherStaff);
      expect(message, rpc.name).toMatch(/FORBIDDEN/);
    }
  });

  it('所属しないユーザー（store_members に無い）は FORBIDDEN', async () => {
    const stranger = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    await db.exec(`insert into auth.users (id, email) values ('${stranger}', 'x@example.com')`);
    const message = await failAs('authenticated', `select call_match($1, $2, 0)`, [ids.rrMatch(1), ids.board(1)], stranger);
    expect(message).toMatch(/FORBIDDEN/);
  });
});

describe('参加者RPC（start / submit）はトークンが要る', () => {
  it('トークンなし（anon）では FORBIDDEN', async () => {
    const message = await failAs('anon', `select submit_match_result($1, 2, 0, 0, null)`, [ids.rrMatch(1)]);
    expect(message).toMatch(/FORBIDDEN/);
  });

  it('期限切れトークンは TOKEN_EXPIRED', async () => {
    const token = await mintExpiredToken(db, ids.team(1));
    const message = await failAs('anon', `select submit_match_result($1, 2, 0, 0, $2)`, [ids.rrMatch(1), token]);
    expect(message).toMatch(/TOKEN_EXPIRED/);
  });

  it('偽のトークンは FORBIDDEN', async () => {
    const message = await failAs('anon', `select submit_match_result($1, 2, 0, 0, 'deadbeef')`, [ids.rrMatch(1)]);
    expect(message).toMatch(/FORBIDDEN/);
  });

  it('own_team：他チームのトークンでは自分が出ない試合を入力できない', async () => {
    // rrMatch(1) は team1 vs team2。team3 のトークンでは FORBIDDEN
    const token = await mintToken(db, { teamId: ids.team(3) });
    const message = await failAs('anon', `select submit_match_result($1, 2, 0, 0, $2)`, [ids.rrMatch(1), token]);
    expect(message).toMatch(/FORBIDDEN/);
  });

  it('own_team：チーム未選択のトークンでは入力できない', async () => {
    const token = await mintToken(db); // team 未選択
    const message = await failAs('anon', `select submit_match_result($1, 2, 0, 0, $2)`, [ids.rrMatch(1), token]);
    expect(message).toMatch(/FORBIDDEN/);
  });
});

describe('入力権限（3.3）の違い', () => {
  it('admin_only：参加者トークンでは入力できない', async () => {
    await db.exec(`update tournaments set input_permission = 'admin_only' where id = '${ids.tournament}'`);
    const token = await mintToken(db, { teamId: ids.team(1) });
    const message = await failAs('anon', `select submit_match_result($1, 2, 0, 0, $2)`, [ids.rrMatch(1), token]);
    expect(message).toMatch(/FORBIDDEN/);
  });

  it('anyone_with_pin：自分が出ない試合でも入力できる', async () => {
    await db.exec(`update tournaments set input_permission = 'anyone_with_pin' where id = '${ids.tournament}'`);
    // team3 のトークンで team1 vs team2 の試合を入力
    const token = await mintToken(db, { teamId: ids.team(3) });
    await db.as('anon');
    const ok = await db.failure(`select submit_match_result($1, 2, 0, 0, $2)`, [ids.rrMatch(1), token]);
    await db.asOwner();
    expect(ok).toBeNull();
    expect((await matchRow(db, ids.rrMatch(1)))['winner_team_id']).toBe(ids.team(1));
  });
});

describe('資格の優先順位（12.5）', () => {
  it('スタッフJWTと参加者トークンが両方あってもスタッフ優先（admin_only でも入力できる）', async () => {
    await db.exec(`update tournaments set input_permission = 'admin_only' where id = '${ids.tournament}'`);
    const token = await mintToken(db, { teamId: ids.team(1) });
    // authenticated（所属スタッフ）＋トークン両方 → staff として扱われ admin_only でも通る
    await db.as('authenticated', ids.staff);
    const ok = await db.failure(`select submit_match_result($1, 2, 0, 0, $2)`, [ids.rrMatch(1), token]);
    await db.asOwner();
    expect(ok).toBeNull();
    const logs = await db.query<{ actor_type: string }>(
      `select actor_type from result_logs where match_id = $1 and action = 'submit'`,
      [ids.rrMatch(1)],
    );
    expect(logs[0]?.actor_type).toBe('staff');
  });
});

describe('verify_pin のレート制限（14章）', () => {
  it('誤PINを5回で端末がロックされ、以降は RATE_LIMITED', async () => {
    const client = 'client-rate-01';
    for (let i = 0; i < 5; i++) {
      const r = await db.query<{ r: { ok: boolean; code: string } }>(
        `select verify_pin('fixture1', '9999', $1) as r`,
        [client],
      );
      expect(r[0]?.r.ok).toBe(false);
    }
    const locked = await db.query<{ r: { ok: boolean; code: string } }>(
      `select verify_pin('fixture1', '1234', $1) as r`,
      [client],
    );
    expect(locked[0]?.r.ok).toBe(false);
    expect(locked[0]?.r.code).toBe('RATE_LIMITED');
  });

  it('正PINは別端末ならロックされていない', async () => {
    const r = await db.query<{ r: { ok: boolean; data?: { token: string } } }>(
      `select verify_pin('fixture1', '1234', 'client-rate-02') as r`,
    );
    expect(r[0]?.r.ok).toBe(true);
    expect(typeof r[0]?.r.data?.token).toBe('string');
  });

  it('非公開（draft）の大会ではPIN発行しない（存在を明かさない）', async () => {
    await db.exec(`update tournaments set status = 'draft' where id = '${ids.tournament}'`);
    const r = await db.query<{ r: { ok: boolean; code: string } }>(
      `select verify_pin('fixture1', '1234', 'client-rate-03') as r`,
    );
    expect(r[0]?.r.ok).toBe(false);
    expect(r[0]?.r.code).toBe('NOT_FOUND');
  });
});

describe('RPC実行権限カタログ（12.5）', () => {
  it('anon は公開RPCだけ、スタッフRPCは実行権限なし', async () => {
    const matrix: { sig: string; anon: boolean }[] = [
      { sig: 'verify_pin(text, text, text)', anon: true },
      { sig: 'select_participant_team(text, uuid, uuid)', anon: true },
      { sig: 'start_match(uuid, int, text)', anon: true },
      { sig: 'submit_match_result(uuid, int, int, int, text)', anon: true },
      { sig: 'call_match(uuid, uuid, int)', anon: false },
      { sig: 'uncall_match(uuid, int)', anon: false },
      { sig: 'correct_result(uuid, int, int, int)', anon: false },
      { sig: 'cancel_result(uuid, int)', anon: false },
      { sig: 'withdraw_team(uuid, text)', anon: false },
    ];
    for (const row of matrix) {
      const r = await db.query<{ anon: boolean; authed: boolean }>(
        `select has_function_privilege('anon', $1, 'EXECUTE') as anon,
                has_function_privilege('authenticated', $1, 'EXECUTE') as authed`,
        [`public.${row.sig}`],
      );
      expect(r[0]?.anon, row.sig).toBe(row.anon);
      // スタッフRPC・公開RPCとも authenticated は実行できる
      expect(r[0]?.authed, row.sig).toBe(true);
    }
  });

  it('旧シグネチャ（actor引数つき）のRPCは存在しない', async () => {
    const old = await db.query<{ c: number }>(
      `select count(*)::int c from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in
         ('call_match','uncall_match','start_match','submit_match_result','correct_result','cancel_result','withdraw_team')
         and pg_get_function_identity_arguments(p.oid) like '%text, text%'`,
    );
    expect(old[0]?.c).toBe(0);
  });
});
