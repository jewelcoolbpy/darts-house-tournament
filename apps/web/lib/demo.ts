/**
 * デモ版のサンプルデータ（NEXT_PUBLIC_DEMO=1・DB接続なし）。
 *
 * 対戦カード・ラウンド編成・順位・ブラケットは packages/domain の関数で生成する
 * （SQLやDBを使わず、本物のアルゴリズムでサンプルを作る）。結果は決定的な脚本で上書きする。
 * 12チーム・2組×6・各4試合（×が各行1つ）＋ 上位2チームの決勝トーナメント。
 */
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
  type StandingRow,
  type TeamId,
} from '@darts/domain';

export type DemoMatchStatus =
  | 'pending'
  | 'called'
  | 'in_progress'
  | 'completed'
  | 'walkover';

export interface DemoTeam {
  id: TeamId;
  entryNo: number;
  name: string;
  groupName: string;
}

export interface DemoMatch {
  id: string;
  seqNo: number;
  phase: 'group' | 'knockout';
  groupName: string | null;
  roundLabel: string;
  teamAId: TeamId | null;
  teamBId: TeamId | null;
  teamAName: string;
  teamBName: string;
  legsA: number | null;
  legsB: number | null;
  winnerTeamId: TeamId | null;
  status: DemoMatchStatus;
  boardName: string | null;
}

export interface DemoGroup {
  name: string;
  teamIds: TeamId[];
  standings: StandingRow[];
  /** 席i×席j に対戦があるか（×判定用）。ある場合は試合ID */
  cell: (a: TeamId, b: TeamId) => DemoMatch | null;
}

export interface DemoSnapshot {
  tournamentName: string;
  statusLabel: string;
  notice: string;
  slug: string;
  updatedAt: string;
  boards: { name: string; current: DemoMatch | null }[];
  teams: DemoTeam[];
  teamName: (id: TeamId | null) => string;
  groups: DemoGroup[];
  matches: DemoMatch[];
  bracket: DemoMatch[];
  myTeamId: TeamId;
}

const PAIR_NAMES = [
  '山田/佐藤', '鈴木/高橋', '田中/伊藤', '渡辺/中村', '小林/加藤', '吉田/山本',
  '松本/井上', '木村/林', '清水/斎藤', '山口/森', '阿部/池田', '橋本/石川',
];

const RED_TARGET = 2; // 2LEG先取

function pickScore(rng: () => number): [number, number] {
  const close = rng() < 0.45;
  const homeWins = rng() < 0.5;
  const loser = close ? 1 : 0;
  return homeWins ? [RED_TARGET, loser] : [loser, RED_TARGET];
}

let snapshot: DemoSnapshot | null = null;

export function getDemoSnapshot(): DemoSnapshot {
  if (snapshot) return snapshot;

  const SEED = 20261204;
  const rng = createRng(SEED);

  const teams: DemoTeam[] = PAIR_NAMES.map((name, i) => ({
    id: `team-${i + 1}`,
    entryNo: i + 1,
    name,
    groupName: '',
  }));
  const nameById = new Map(teams.map((t) => [t.id, t.name]));
  const teamName = (id: TeamId | null): string => (id ? (nameById.get(id) ?? '—') : '勝者待ち');

  const assignments = assignGroups(
    teams.map((t) => ({ id: t.id, entryNo: t.entryNo })),
    { groupCount: 2, capacity: 6, distribution: 'even', assignMethod: 'entry_order' },
    rng,
  );

  interface GroupBuild {
    name: string;
    teamIds: TeamId[];
    rounds: (readonly [number, number])[][];
  }
  const builds: GroupBuild[] = assignments.map((a, idx) => {
    const name = String.fromCharCode(65 + idx);
    for (const id of a.teamIds) {
      const t = teams.find((x) => x.id === id);
      if (t) t.groupName = name;
    }
    const pairs = buildPairs(a.teamIds.length, 4, createRng(SEED + idx));
    return { name, teamIds: [...a.teamIds], rounds: buildRounds(a.teamIds.length, pairs) };
  });

  // 設計書 9.2：各組の第1ラウンドを A→B の順、次に第2ラウンド…で通し番号を振る
  const maxRounds = Math.max(...builds.map((b) => b.rounds.length));
  const matches: DemoMatch[] = [];
  let seq = 0;
  for (let r = 0; r < maxRounds; r++) {
    for (const b of builds) {
      for (const [sa, sb] of b.rounds[r] ?? []) {
        const teamAId = b.teamIds[sa]!;
        const teamBId = b.teamIds[sb]!;
        seq += 1;
        matches.push({
          id: `m-${b.name}-${seq}`,
          seqNo: seq,
          phase: 'group',
          groupName: b.name,
          roundLabel: `第${r + 1}ラウンド`,
          teamAId,
          teamBId,
          teamAName: teamName(teamAId),
          teamBName: teamName(teamBId),
          legsA: null,
          legsB: null,
          winnerTeamId: null,
          status: 'pending',
          boardName: null,
        });
      }
    }
  }

  // 結果の脚本：大半を完了、1件を試合中、1件を呼出中、残りは待機
  const groupMatches = matches.filter((m) => m.phase === 'group');
  const playCount = Math.round(groupMatches.length * 0.72);
  groupMatches.forEach((m, i) => {
    if (i < playCount) {
      const [a, bb] = pickScore(rng);
      m.legsA = a;
      m.legsB = bb;
      m.winnerTeamId = a > bb ? m.teamAId : m.teamBId;
      m.status = 'completed';
    }
  });
  // 状態を見せるための上書き
  const firstPending = groupMatches.find((m) => m.status === 'pending');
  if (firstPending) {
    firstPending.status = 'in_progress';
    firstPending.boardName = '1番台';
  }
  const secondPending = groupMatches.filter((m) => m.status === 'pending')[0];
  if (secondPending) {
    secondPending.status = 'called';
    secondPending.boardName = '2番台';
  }

  // 順位（確定済み試合から計算）
  const resultsFor = (ids: TeamId[]): MatchResult[] =>
    groupMatches
      .filter((m) => m.teamAId && m.teamBId && ids.includes(m.teamAId) && ids.includes(m.teamBId))
      .map((m) => ({
        teamA: m.teamAId!,
        teamB: m.teamBId!,
        legsA: m.legsA,
        legsB: m.legsB,
        status: m.status === 'completed' ? ('completed' as const) : ('pending' as const),
      }));

  const groups: DemoGroup[] = builds.map((b) => {
    const standings = computeStandings(
      b.teamIds,
      resultsFor(b.teamIds),
      toCriteria(DEFAULT_TIEBREAKERS),
      [],
    );
    const cell = (a: TeamId, c: TeamId): DemoMatch | null =>
      groupMatches.find(
        (m) =>
          (m.teamAId === a && m.teamBId === c) || (m.teamAId === c && m.teamBId === a),
      ) ?? null;
    return { name: b.name, teamIds: b.teamIds, standings, cell };
  });

  // 決勝トーナメント（上位2＝4チーム）
  const groupStandings: GroupStanding[] = groups.map((g) => ({
    groupId: `grp-${g.name}`,
    name: g.name,
    rows: g.standings,
  }));
  const seeding = seedBracket(
    groupStandings,
    { advancePerGroup: 2, wildcards: 0, seeding: 'standard' },
    createRng(SEED),
  );
  const bracketRaw = buildBracket(seeding, { thirdPlace: true });

  // 表示用に変換。準決勝の片方だけ完了させ、勝者を決勝へ置く
  const slotTeam = new Map<string, TeamId | null>();
  for (const m of bracketRaw) {
    slotTeam.set(`${m.key}:a`, m.teamA);
    slotTeam.set(`${m.key}:b`, m.teamB);
  }
  const bracket: DemoMatch[] = [];
  const roundLabel = (kind: string): string =>
    kind === 'final' ? '決勝' : kind === 'third_place' ? '3位決定戦' : kind === 'semi_final' ? '準決勝' : '1回戦';

  // 準決勝1を完了にして勝者を決勝スロットへ
  const semis = bracketRaw.filter((m) => m.round.kind === 'semi_final');
  const semi1 = semis[0];
  let semi1Winner: TeamId | null = null;
  if (semi1) {
    semi1Winner = semi1.teamA;
    if (semi1Winner && semi1.nextMatchKey && semi1.nextSlot) {
      slotTeam.set(`${semi1.nextMatchKey}:${semi1.nextSlot}`, semi1Winner);
    }
  }

  bracketRaw.forEach((m, i) => {
    seq += 1;
    const a = slotTeam.get(`${m.key}:a`) ?? null;
    const bb = slotTeam.get(`${m.key}:b`) ?? null;
    let status: DemoMatchStatus = 'pending';
    let legsA: number | null = null;
    let legsB: number | null = null;
    let winner: TeamId | null = null;
    let board: string | null = null;
    if (m.key === semi1?.key) {
      status = 'completed';
      legsA = 2;
      legsB = 1;
      winner = semi1Winner;
    } else if (m.round.kind === 'semi_final') {
      status = 'in_progress';
      board = '1番台';
    }
    bracket.push({
      id: `ko-${m.key}`,
      seqNo: seq,
      phase: 'knockout',
      groupName: null,
      roundLabel: roundLabel(m.round.kind),
      teamAId: a,
      teamBId: bb,
      teamAName: teamName(a),
      teamBName: teamName(bb),
      legsA,
      legsB,
      winnerTeamId: winner,
      status,
      boardName: board,
    });
    void i;
  });

  const boards = [
    { name: '1番台', current: groupMatches.find((m) => m.status === 'in_progress') ?? null },
    { name: '2番台', current: null as DemoMatch | null },
  ];

  snapshot = {
    tournamentName: '12月 ハウストーナメント',
    statusLabel: '予選進行中',
    notice: '2番台の調整中です。呼ばれたチームは1番台へお願いします。',
    slug: 'demo',
    updatedAt: '20:31:05',
    boards,
    teams,
    teamName,
    groups,
    matches,
    bracket,
    myTeamId: groups[0]?.teamIds[2] ?? 'team-1',
  };
  return snapshot;
}
