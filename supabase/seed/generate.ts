/**
 * supabase/seed.sql を生成する（出力はコミットする）。
 *
 * 対戦カード・ラウンド編成・順位・ブラケットは packages/domain の関数で作る。
 * SQL 側で同じロジックを書き直すと二重管理になるため（CLAUDE.md）。
 *
 * 結果が入っている試合は INSERT で直接埋めず、submit_match_result RPC を呼ぶ形で出力する。
 * version・勝者の次枠・result_logs・大会ステータスが実運用と必ず一致するようにするため。
 *
 *   pnpm db:seed:gen
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  assignGroups,
  buildBracket,
  buildPairs,
  buildRounds,
  computeStandings,
  createRng,
  DEFAULT_TIEBREAKERS,
  seedBracket,
  toCriteria,
  type GroupStanding,
  type MatchResult,
  type Pair,
  type TeamId,
} from '@darts/domain';

// ---------------------------------------------------------------- 決定的な ID

let uuidCounter = 0;
function nextUuid(): string {
  uuidCounter += 1;
  const hex = uuidCounter.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

function sqlText(value: string | null): string {
  if (value === null) return 'null';
  return `'${value.replace(/'/g, "''")}'`;
}

// ---------------------------------------------------------------- 大会の組み立て

interface TournamentSpec {
  readonly name: string;
  readonly slug: string;
  readonly status: 'draft' | 'group_stage' | 'finished';
  readonly teamCount: number;
  readonly groupCount: number;
  readonly matchesPerTeam: number;
  readonly seed: number;
  /** 予選の結果をどこまで入れるか（0〜1） */
  readonly groupProgress: number;
  /** 決勝まで進めるか */
  readonly runKnockout: boolean;
  readonly boardCount: number;
}

const specs: readonly TournamentSpec[] = [
  {
    name: '12月ハウストーナメント（進行中）',
    slug: 'dec-house-28',
    status: 'group_stage',
    teamCount: 28,
    groupCount: 4,
    matchesPerTeam: 4,
    seed: 20261205,
    groupProgress: 0.4,
    runKnockout: false,
    boardCount: 4,
  },
  {
    name: '1月ハウストーナメント（準備中）',
    slug: 'jan-house-draft',
    status: 'draft',
    teamCount: 8,
    groupCount: 2,
    matchesPerTeam: 3,
    seed: 20270110,
    groupProgress: 0,
    runKnockout: false,
    boardCount: 2,
  },
  {
    name: '11月ハウストーナメント（完了）',
    slug: 'nov-house-done',
    status: 'finished',
    teamCount: 8,
    groupCount: 2,
    matchesPerTeam: 3,
    seed: 20261107,
    groupProgress: 1,
    runKnockout: true,
    boardCount: 2,
  },
];

const STORE_ID = nextUuid();
// 開発用PIN「1234」。適用時に DB 側で本物の bcrypt ハッシュを生成する（medium 4 の修正）。
// seed はローカル／開発用プロジェクトでのみ適用され、本番では走らない。
const PIN_HASH_SQL = "extensions.crypt('1234', extensions.gen_salt('bf'))";

const lines: string[] = [];
const push = (line = ''): void => void lines.push(line);

push('-- このファイルは supabase/seed/generate.ts が生成する。直接編集しない。');
push('-- 再生成: pnpm db:seed:gen');
push('--');
push('-- 対戦カード・順位・ブラケットは packages/domain の関数で作っている。');
push('-- 結果は直接 INSERT/UPDATE。勝者の次枠・result_logs・ステータスを生成時に埋める。');
push('-- PINは開発用 1234（extensions.crypt でハッシュ化）。本番では使わない。');
push('--');
push('-- 開発用の大会PINはすべて 1234。');
push();
push('begin;');
push();
push(`insert into stores (id, name) values (${sqlText(STORE_ID)}, 'ダーツバー サンプル');`);
push();

/** 2LEG先取の結果を決定的に作る */
function pickScore(rng: () => number): readonly [number, number] {
  const close = rng() < 0.5;
  const homeWins = rng() < 0.5;
  const loserLegs = close ? 1 : 0;
  return homeWins ? [2, loserLegs] : [loserLegs, 2];
}

for (const spec of specs) {
  const rng = createRng(spec.seed);
  const tournamentId = nextUuid();
  const rrStageId = nextUuid();
  const eventDate =
    spec.status === 'finished' ? '2026-11-07' : spec.status === 'draft' ? '2027-01-10' : '2026-12-05';

  push(`-- ---------------------------------------------------------------- ${spec.name}`);
  push(
    `insert into tournaments (id, store_id, name, event_date, start_time, notice, public_slug, status,` +
      ` team_size, entry_mode, input_permission, pin_hash, screen_token, settings) values (`,
  );
  push(
    `  ${sqlText(tournamentId)}, ${sqlText(STORE_ID)}, ${sqlText(spec.name)}, ${sqlText(eventDate)}, '19:30',` +
      ` ${sqlText('飲み物の持ち込みはご遠慮ください')}, ${sqlText(spec.slug)}, 'draft',`,
  );
  push(
    `  2, 'admin_entry', 'own_team', ${PIN_HASH_SQL}, ${sqlText(`screen-${spec.slug}`)},` +
      ` '{"withdrawalPolicy":"walkover_loss","autoCall":true,"callMeansStart":false,"restMinutes":3,"checkedInOnly":false}'`,
  );
  push(');');
  push();

  // ボード
  const boardIds: string[] = [];
  for (let i = 0; i < spec.boardCount; i++) {
    const id = nextUuid();
    boardIds.push(id);
    push(
      `insert into boards (id, tournament_id, name, seq) values (${sqlText(id)}, ${sqlText(tournamentId)}, ${sqlText(`${i + 1}番台`)}, ${i + 1});`,
    );
  }
  push();

  // チームと選手
  const teams = Array.from({ length: spec.teamCount }, (_, i) => ({
    id: nextUuid(),
    entryNo: i + 1,
    name: `チーム${String(i + 1).padStart(2, '0')}`,
    rating: 40 + ((i * 7) % 40),
  }));
  for (const team of teams) {
    push(
      `insert into teams (id, tournament_id, entry_no, name, rating, checked_in) values (${sqlText(team.id)}, ${sqlText(tournamentId)}, ${team.entryNo}, ${sqlText(team.name)}, ${team.rating}, true);`,
    );
    push(
      `insert into players (team_id, position, name) values (${sqlText(team.id)}, 1, ${sqlText(`選手${team.entryNo}A`)}), (${sqlText(team.id)}, 2, ${sqlText(`選手${team.entryNo}B`)});`,
    );
  }
  push();

  // 予選ステージ
  const rrConfig = {
    groupCount: spec.groupCount,
    capacity: 12,
    matchesPerTeam: spec.matchesPerTeam,
    distribution: 'even' as const,
    assignMethod: 'entry_order' as const,
    seed: spec.seed,
    tiebreakers: DEFAULT_TIEBREAKERS,
    allowIncompleteHeadToHead: false,
    advancePerGroup: 2,
    wildcards: 0,
  };
  push(
    `insert into stages (id, tournament_id, kind, seq, match_format, config, status) values (${sqlText(rrStageId)}, ${sqlText(tournamentId)}, 'round_robin', 1, '{"type":"first_to","legs":2}', ${sqlText(JSON.stringify(rrConfig))}, ${spec.status === 'draft' ? "'pending'" : "'active'"});`,
  );
  push();

  const assignments = assignGroups(
    teams.map((t) => ({ id: t.id, entryNo: t.entryNo, rating: t.rating })),
    {
      groupCount: spec.groupCount,
      capacity: 12,
      distribution: 'even',
      assignMethod: 'entry_order',
    },
    rng,
  );

  interface GroupInfo {
    readonly id: string;
    readonly name: string;
    readonly teamIds: readonly TeamId[];
    readonly rounds: Pair[][];
  }
  const groups: GroupInfo[] = [];

  for (const [index, assignment] of assignments.entries()) {
    const groupId = nextUuid();
    const groupName = String.fromCharCode(65 + index);
    const pairSeed = spec.seed + index;
    push(
      `insert into groups (id, stage_id, name, seq, matches_per_team, pair_seed) values (${sqlText(groupId)}, ${sqlText(rrStageId)}, ${sqlText(groupName)}, ${index + 1}, ${spec.matchesPerTeam}, ${pairSeed});`,
    );
    for (const [seat, teamId] of assignment.teamIds.entries()) {
      push(
        `insert into group_teams (group_id, stage_id, team_id, seat) values (${sqlText(groupId)}, ${sqlText(rrStageId)}, ${sqlText(teamId)}, ${seat});`,
      );
    }

    const n = assignment.teamIds.length;
    const pairs = buildPairs(n, spec.matchesPerTeam, createRng(pairSeed));
    groups.push({
      id: groupId,
      name: groupName,
      teamIds: assignment.teamIds,
      rounds: buildRounds(n, pairs),
    });
  }
  push();

  // 設計書 9.2：各グループの第1ラウンドを A→B→C… の順に並べ、次に第2ラウンド
  const maxRounds = Math.max(...groups.map((g) => g.rounds.length));
  let seqNo = 0;
  const rrMatches: { id: string; teamA: TeamId; teamB: TeamId }[] = [];

  for (let round = 0; round < maxRounds; round++) {
    for (const group of groups) {
      const pairsInRound = group.rounds[round] ?? [];
      for (const [seatA, seatB] of pairsInRound) {
        const teamA = group.teamIds[seatA];
        const teamB = group.teamIds[seatB];
        if (teamA === undefined || teamB === undefined) continue;
        seqNo += 1;
        const matchId = nextUuid();
        rrMatches.push({ id: matchId, teamA, teamB });
        push(
          `insert into matches (id, tournament_id, stage_id, group_id, round_no, seq_no, team_a_id, team_b_id) values (${sqlText(matchId)}, ${sqlText(tournamentId)}, ${sqlText(rrStageId)}, ${sqlText(group.id)}, ${round + 1}, ${seqNo}, ${sqlText(teamA)}, ${sqlText(teamB)});`,
        );
      }
    }
  }
  push();

  // 公開してから結果を入れる（draft の大会は公開しない）
  if (spec.status !== 'draft') {
    push(`update tournaments set status = 'group_stage' where id = ${sqlText(tournamentId)};`);
    push();
  }

  // 予選結果（直接 UPDATE ＋ result_logs）
  const played = Math.round(rrMatches.length * spec.groupProgress);
  const results = new Map<string, readonly [number, number]>();
  for (let i = 0; i < played; i++) {
    const match = rrMatches[i];
    if (!match) continue;
    const score = pickScore(rng);
    results.set(match.id, score);
    const winner = score[0] > score[1] ? match.teamA : match.teamB;
    push(
      `update matches set legs_a = ${score[0]}, legs_b = ${score[1]}, winner_team_id = ${sqlText(winner)},` +
        ` status = 'completed', completed_at = now(), version = 1 where id = ${sqlText(match.id)};`,
    );
    push(
      `insert into result_logs (match_id, action, actor_type, actor_ref, after) values (` +
        `${sqlText(match.id)}, 'submit', 'system', 'seed', jsonb_build_object('legs_a', ${score[0]}, 'legs_b', ${score[1]}));`,
    );
  }
  if (played > 0) push();

  if (!spec.runKnockout) {
    push();
    continue;
  }

  // ---- 予選確定 → 決勝生成（packages/domain で計算）
  const matchResults: MatchResult[] = rrMatches.map((m) => {
    const score = results.get(m.id);
    return score === undefined
      ? { teamA: m.teamA, teamB: m.teamB, legsA: null, legsB: null, status: 'pending' as const }
      : {
          teamA: m.teamA,
          teamB: m.teamB,
          legsA: score[0],
          legsB: score[1],
          status: 'completed' as const,
        };
  });

  const standings: GroupStanding[] = groups.map((group) => ({
    groupId: group.id,
    name: group.name,
    rows: computeStandings(
      [...group.teamIds],
      matchResults.filter(
        (m) => group.teamIds.includes(m.teamA) && group.teamIds.includes(m.teamB),
      ),
      toCriteria(DEFAULT_TIEBREAKERS),
      [],
    ),
  }));

  const snapshot = standings.map((g) => ({ groupId: g.groupId, rows: g.rows }));
  push(
    `update stages set status = 'finalized', finalized_at = now(), standings_snapshot = ${sqlText(JSON.stringify(snapshot))} where id = ${sqlText(rrStageId)};`,
  );

  const seeding = seedBracket(
    standings,
    { advancePerGroup: 2, wildcards: 0, seeding: 'standard' },
    createRng(spec.seed),
  );
  const bracket = buildBracket(seeding, { thirdPlace: true });

  const koStageId = nextUuid();
  const koConfig = { seeding: 'standard' as const, thirdPlace: true };
  push(
    `insert into stages (id, tournament_id, kind, seq, match_format, config, status) values (${sqlText(koStageId)}, ${sqlText(tournamentId)}, 'single_elimination', 2, '{"type":"first_to","legs":2}', ${sqlText(JSON.stringify(koConfig))}, 'active');`,
  );
  push();

  const idByKey = new Map<string, string>(bracket.map((m) => [m.key, nextUuid()]));

  // seq_no は buildBracket が返した並び（1回戦の上の山から順）で振る（設計書 9.2）
  const seqByKey = new Map<string, number>();
  for (const match of bracket) {
    seqNo += 1;
    seqByKey.set(match.key, seqNo);
  }

  // ブラケットの進行を JS で決定的にシミュレートし、最終状態を直接 INSERT する。
  // 旧版は submit_match_result RPC を呼んでいたが、RPC は auth を要求するため seed からは呼ばない。
  interface KoState {
    teamA: TeamId | null;
    teamB: TeamId | null;
    legsA: number | null;
    legsB: number | null;
    winner: TeamId | null;
    status: 'pending' | 'walkover' | 'completed';
    completed: boolean;
  }
  const state = new Map<string, KoState>();
  for (const m of bracket) {
    state.set(m.key, {
      teamA: m.teamA,
      teamB: m.teamB,
      legsA: null,
      legsB: null,
      winner: m.winnerTeamId,
      status: m.isBye ? 'walkover' : 'pending',
      completed: m.isBye,
    });
  }
  const place = (key: string | null, slot: 'a' | 'b' | null, team: TeamId | null): void => {
    if (!key || !slot || !team) return;
    const st = state.get(key);
    if (!st) return;
    if (slot === 'a') st.teamA = team;
    else st.teamB = team;
  };
  // BYE の勝者を次へ
  for (const m of bracket) {
    if (!m.isBye) continue;
    place(m.nextMatchKey, m.nextSlot, m.winnerTeamId);
  }
  // 上の山から順に全試合を消化（決勝まで完了した大会を作る）
  for (const m of bracket) {
    const st = state.get(m.key);
    if (!st || st.completed || st.teamA === null || st.teamB === null) continue;
    const score = pickScore(rng);
    st.legsA = score[0];
    st.legsB = score[1];
    st.winner = score[0] > score[1] ? st.teamA : st.teamB;
    const loser = st.winner === st.teamA ? st.teamB : st.teamA;
    st.status = 'completed';
    st.completed = true;
    place(m.nextMatchKey, m.nextSlot, st.winner);
    place(m.loserNextMatchKey, m.loserNextSlot, loser);
  }

  // next_match_id の参照先が先に存在する必要があるため、後のラウンドから INSERT する
  const ordered = [...bracket].sort((a, b) => b.roundNo - a.roundNo);
  for (const match of ordered) {
    const id = idByKey.get(match.key);
    const seq = seqByKey.get(match.key);
    const st = state.get(match.key);
    if (id === undefined || seq === undefined || !st) continue;
    const nextId = match.nextMatchKey === null ? null : (idByKey.get(match.nextMatchKey) ?? null);
    const loserNextId =
      match.loserNextMatchKey === null ? null : (idByKey.get(match.loserNextMatchKey) ?? null);
    const completedAt = st.completed ? 'now()' : 'null';
    push(
      `insert into matches (id, tournament_id, stage_id, round_no, seq_no, bracket_pos, team_a_id, team_b_id,` +
        ` legs_a, legs_b, next_match_id, next_slot, loser_next_match_id, loser_next_slot, is_bye, status, winner_team_id, completed_at) values (`,
    );
    push(
      `  ${sqlText(id)}, ${sqlText(tournamentId)}, ${sqlText(koStageId)}, ${match.roundNo}, ${seq}, ${match.posInRound},` +
        ` ${sqlText(st.teamA)}, ${sqlText(st.teamB)}, ${st.legsA ?? 'null'}, ${st.legsB ?? 'null'},` +
        ` ${sqlText(nextId)}, ${sqlText(match.nextSlot)}, ${sqlText(loserNextId)}, ${sqlText(match.loserNextSlot)},` +
        ` ${match.isBye}, '${st.status}', ${sqlText(st.winner)}, ${completedAt}`,
    );
    push(');');
    if (st.completed && !match.isBye) {
      push(
        `insert into result_logs (match_id, action, actor_type, actor_ref, after) values (` +
          `${sqlText(id)}, 'submit', 'system', 'seed', jsonb_build_object('legs_a', ${st.legsA ?? 0}, 'legs_b', ${st.legsB ?? 0}));`,
      );
    }
  }
  push();
  // 決勝ステージが全部終わっていれば大会は完了
  const allKoDone = bracket.every((m) => state.get(m.key)?.completed);
  push(
    `update tournaments set status = '${allKoDone ? 'finished' : 'knockout'}' where id = ${sqlText(tournamentId)};`,
  );
  push();
}

push('commit;');
push();

const here = dirname(fileURLToPath(import.meta.url));
const outPath = join(here, '..', 'seed.sql');
writeFileSync(outPath, lines.join('\n'), 'utf8');
// eslint-disable-next-line no-console
console.log(`wrote ${outPath} (${lines.length} lines)`);
