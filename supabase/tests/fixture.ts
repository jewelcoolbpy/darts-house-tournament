import type { Db } from './helpers';

export const ids = {
  store: '10000000-0000-4000-8000-000000000001',
  otherStore: '10000000-0000-4000-8000-000000000002',
  staff: 'aaaa0000-0000-4000-8000-000000000001',
  otherStaff: 'aaaa0000-0000-4000-8000-000000000002',
  tournament: '20000000-0000-4000-8000-000000000001',
  rrStage: '21000000-0000-4000-8000-000000000001',
  koStage: '22000000-0000-4000-8000-000000000001',
  group: '23000000-0000-4000-8000-000000000001',
  team: (n: number) => `30000000-0000-4000-8000-00000000000${n}`,
  board: (n: number) => `40000000-0000-4000-8000-00000000000${n}`,
  rrMatch: (n: number) => `50000000-0000-4000-8000-00000000000${n}`,
  final: '60000000-0000-4000-8000-000000000001',
  third: '60000000-0000-4000-8000-000000000002',
  sf1: '60000000-0000-4000-8000-000000000003',
  sf2: '60000000-0000-4000-8000-000000000004',
} as const;

/**
 * 予選（4チーム・2試合）と決勝（準決勝2・3位決定戦・決勝）を持つ大会を作る。
 * 試合形式は 2LEG先取。
 */
export async function seedFixture(db: Db): Promise<void> {
  await db.exec(`
    insert into stores (id, name) values ('${ids.store}', '店舗'), ('${ids.otherStore}', '別店舗');

    insert into auth.users (id, email) values
      ('${ids.staff}', 'staff@example.com'), ('${ids.otherStaff}', 'other@example.com');
    insert into store_members (store_id, user_id, role) values
      ('${ids.store}', '${ids.staff}', 'owner'),
      ('${ids.otherStore}', '${ids.otherStaff}', 'owner');

    -- PIN は 1234（本物の bcrypt）。入力権限は既定 own_team
    insert into tournaments (id, store_id, name, event_date, public_slug, entry_mode, pin_hash, screen_token, status, settings)
    values ('${ids.tournament}', '${ids.store}', '大会', '2026-12-05', 'fixture1', 'admin_entry',
            extensions.crypt('1234', extensions.gen_salt('bf')), 't', 'group_stage',
            '{"withdrawalPolicy":"walkover_loss","autoCall":false,"callMeansStart":false,"restMinutes":3,"checkedInOnly":false}');

    insert into stages (id, tournament_id, kind, seq, match_format, config) values
      ('${ids.rrStage}', '${ids.tournament}', 'round_robin', 1, '{"type":"first_to","legs":2}', '{}'),
      ('${ids.koStage}', '${ids.tournament}', 'single_elimination', 2, '{"type":"first_to","legs":2}', '{}');

    insert into groups (id, stage_id, name, seq, matches_per_team, pair_seed)
    values ('${ids.group}', '${ids.rrStage}', 'A', 1, 3, 42);

    insert into teams (id, tournament_id, entry_no, name) values
      ('${ids.team(1)}', '${ids.tournament}', 1, 'チーム1'),
      ('${ids.team(2)}', '${ids.tournament}', 2, 'チーム2'),
      ('${ids.team(3)}', '${ids.tournament}', 3, 'チーム3'),
      ('${ids.team(4)}', '${ids.tournament}', 4, 'チーム4');

    insert into group_teams (group_id, stage_id, team_id, seat) values
      ('${ids.group}', '${ids.rrStage}', '${ids.team(1)}', 0),
      ('${ids.group}', '${ids.rrStage}', '${ids.team(2)}', 1),
      ('${ids.group}', '${ids.rrStage}', '${ids.team(3)}', 2),
      ('${ids.group}', '${ids.rrStage}', '${ids.team(4)}', 3);

    insert into boards (id, tournament_id, name, seq, active) values
      ('${ids.board(1)}', '${ids.tournament}', '1番台', 1, true),
      ('${ids.board(2)}', '${ids.tournament}', '2番台', 2, true),
      ('${ids.board(3)}', '${ids.tournament}', '3番台', 3, false);

    -- 予選2試合
    insert into matches (id, tournament_id, stage_id, group_id, round_no, seq_no, team_a_id, team_b_id) values
      ('${ids.rrMatch(1)}', '${ids.tournament}', '${ids.rrStage}', '${ids.group}', 1, 1, '${ids.team(1)}', '${ids.team(2)}'),
      ('${ids.rrMatch(2)}', '${ids.tournament}', '${ids.rrStage}', '${ids.group}', 1, 2, '${ids.team(3)}', '${ids.team(4)}');

    -- 決勝トーナメント（参照先を先に作る）
    insert into matches (id, tournament_id, stage_id, round_no, seq_no, bracket_pos) values
      ('${ids.final}', '${ids.tournament}', '${ids.koStage}', 2, 13, 0),
      ('${ids.third}', '${ids.tournament}', '${ids.koStage}', 2, 12, 1);

    insert into matches (id, tournament_id, stage_id, round_no, seq_no, bracket_pos,
                         team_a_id, team_b_id, next_match_id, next_slot, loser_next_match_id, loser_next_slot) values
      ('${ids.sf1}', '${ids.tournament}', '${ids.koStage}', 1, 10, 0,
       '${ids.team(1)}', '${ids.team(2)}', '${ids.final}', 'a', '${ids.third}', 'a'),
      ('${ids.sf2}', '${ids.tournament}', '${ids.koStage}', 1, 11, 1,
       '${ids.team(3)}', '${ids.team(4)}', '${ids.final}', 'b', '${ids.third}', 'b');
  `);
}

export async function matchRow(db: Db, id: string): Promise<Record<string, unknown>> {
  const rows = await db.query<Record<string, unknown>>(`select * from matches where id = $1`, [id]);
  const row = rows[0];
  if (!row) throw new Error(`match not found: ${id}`);
  return row;
}


/** 参加者トークンを1つ発行する（verify_pin を通す）。team を選べば select も行う */
export async function mintToken(
  db: Db,
  opts: { pin?: string; clientId?: string; teamId?: string } = {},
): Promise<string> {
  const pin = opts.pin ?? '1234';
  const clientId = opts.clientId ?? `client-${Math.random().toString(36).slice(2, 12)}`;
  const rows = await db.query<{ r: { ok: boolean; data?: { token: string } } }>(
    `select verify_pin('fixture1', $1, $2) as r`,
    [pin, clientId],
  );
  const token = rows[0]?.r.data?.token;
  if (!token) throw new Error(`verify_pin failed: ${JSON.stringify(rows[0]?.r)}`);
  if (opts.teamId) {
    await db.query(`select select_participant_team($1, $2, $3)`, [token, ids.tournament, opts.teamId]);
  }
  return token;
}

/** 期限切れトークンを1つ作る（直接 insert） */
export async function mintExpiredToken(db: Db, teamId?: string): Promise<string> {
  const token = `expired-${Math.random().toString(36).slice(2, 14)}`;
  await db.query(
    `insert into participant_sessions (tournament_id, team_id, token_hash, expires_at)
     values ($1, $2, app.token_hash($3), now() - interval '1 hour')`,
    [ids.tournament, teamId ?? null, token],
  );
  return token;
}
