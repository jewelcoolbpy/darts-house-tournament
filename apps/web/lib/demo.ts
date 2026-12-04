/**
 * デモ版のサンプルデータ（NEXT_PUBLIC_DEMO=1・DB接続なし）。
 *
 * 対戦カード・ラウンド編成・順位・ブラケット・進行表は packages/domain の純粋関数で生成する。
 * 28チーム・4組・各4試合・4台。予選進行中（一部試合中）＋ 決勝まで終わったサンプル大会。
 * 引き分けは存在しない（2LEG先取）。ロビン表は ○勝ち／×負け／塗りつぶし＝対戦なし。
 */
import {
  assignGroups,
  buildBracket,
  buildPairs,
  buildRounds,
  buildTimetable,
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

export type MatchState = 'pending' | 'called' | 'in_progress' | 'completed' | 'walkover';

export interface Team {
  id: TeamId;
  entryNo: number;
  name: string;
  groupName: string;
}

export interface Match {
  id: string;
  seqNo: number;
  phase: 'group' | 'knockout';
  groupName: string | null;
  roundLabel: string;
  teamAId: TeamId | null;
  teamBId: TeamId | null;
  teamA: string;
  teamB: string;
  legsA: number | null;
  legsB: number | null;
  winnerTeamId: TeamId | null;
  state: MatchState;
  boardName: string | null;
  /** 進行表の巡と予定開始時刻 */
  round: number | null;
  plannedAt: string | null;
}

export interface Group {
  name: string;
  teamIds: TeamId[];
  standings: StandingRow[];
  cell: (rowTeam: TeamId, colTeam: TeamId) => Match | null;
}

export interface Board {
  id: string;
  name: string;
  current: Match | null;
  elapsedMin: number | null;
}

export interface Snapshot {
  tournamentName: string;
  statusLabel: string;
  notice: string;
  slug: string;
  updatedAt: string;
  playedCount: number;
  totalCount: number;
  boards: Board[];
  teams: Team[];
  teamName: (id: TeamId | null) => string;
  groups: Group[];
  matches: Match[];
  bracket: Match[];
  timetableRounds: number;
  endAt: string;
  myTeamId: TeamId;
  legsToWin: number;
}

const PAIR_NAMES = [
  '山田 / 佐藤', '鈴木 / 高橋', '田中 / 伊藤', '渡辺 / 中村', '小林 / 加藤', '吉田 / 山本', '松本 / 井上',
  '木村 / 林', '清水 / 斎藤', '山口 / 森', '阿部 / 池田', '橋本 / 石川', '前田 / 藤田', '岡田 / 後藤',
  '長谷川 / 村上', '近藤 / 石井', '坂本 / 遠藤', '青木 / 藤井', '西村 / 福田', '太田 / 三浦', '藤原 / 岡本',
  '松田 / 中島', '中野 / 原田', '小川 / 竹内', '金子 / 和田', '中山 / 石田', '上田 / 森田', '原 / 柴田',
];

const TARGET = 2; // 2LEG先取（引き分けなし）
const SEED = 20261206;

function fmtTime(ms: number): string {
  const d = new Date(ms);
  const h = d.getUTCHours().toString().padStart(2, '0');
  const m = d.getUTCMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

/** 2LEG先取の決定的スコア（引き分けなし） */
function pickScore(rng: () => number): [number, number] {
  const close = rng() < 0.45;
  const homeWins = rng() < 0.5;
  const loser = close ? 1 : 0;
  return homeWins ? [TARGET, loser] : [loser, TARGET];
}

let cached: Snapshot | null = null;

export function getSnapshot(): Snapshot {
  if (cached) return cached;

  const rng = createRng(SEED);
  const teams: Team[] = PAIR_NAMES.map((name, i) => ({
    id: `team-${i + 1}`,
    entryNo: i + 1,
    name,
    groupName: '',
  }));
  const nameById = new Map(teams.map((t) => [t.id, t.name]));
  const teamName = (id: TeamId | null): string => (id ? (nameById.get(id) ?? '—') : '勝者待ち');

  const assignments = assignGroups(
    teams.map((t) => ({ id: t.id, entryNo: t.entryNo })),
    { groupCount: 4, capacity: 7, distribution: 'even', assignMethod: 'entry_order' },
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

  // 設計書 9.2：各組の第1ラウンドを A→B→C→D、次に第2ラウンド…で通し番号
  const maxRounds = Math.max(...builds.map((b) => b.rounds.length));
  const matches: Match[] = [];
  let seq = 0;
  for (let r = 0; r < maxRounds; r++) {
    for (const b of builds) {
      for (const [sa, sb] of b.rounds[r] ?? []) {
        const teamAId = b.teamIds[sa];
        const teamBId = b.teamIds[sb];
        if (teamAId === undefined || teamBId === undefined) continue;
        seq += 1;
        matches.push({
          id: `m-${seq}`,
          seqNo: seq,
          phase: 'group',
          groupName: b.name,
          roundLabel: `第${r + 1}巡`,
          teamAId,
          teamBId,
          teamA: teamName(teamAId),
          teamB: teamName(teamBId),
          legsA: null,
          legsB: null,
          winnerTeamId: null,
          state: 'pending',
          boardName: null,
          round: null,
          plannedAt: null,
        });
      }
    }
  }

  // 進行表（4台・19:30開始・12分）
  const tt = buildTimetable(
    matches.map((m) => ({ id: m.id, teamA: m.teamAId ?? '', teamB: m.teamBId ?? '', groupId: m.groupName })),
    [1, 2, 3, 4].map((n) => ({ id: `board-${n}`, groupIds: null })),
    { startAt: Date.UTC(2026, 11, 6, 19, 30), minutesPerMatch: 12 },
  );
  const boardName = new Map([['board-1', '1番台'], ['board-2', '2番台'], ['board-3', '3番台'], ['board-4', '4番台']]);
  const slotByMatch = new Map(tt.slots.map((s) => [s.matchId, s]));
  for (const m of matches) {
    const slot = slotByMatch.get(m.id);
    if (slot) {
      m.round = slot.round;
      m.plannedAt = fmtTime(slot.plannedStartAt);
      m.roundLabel = `第${slot.round}巡`;
      m.boardName = boardName.get(slot.boardId) ?? null;
    }
  }
  // 進行順（巡→台）に並べ替え
  matches.sort((a, b) => (a.round ?? 0) - (b.round ?? 0) || (a.boardName ?? '').localeCompare(b.boardName ?? ''));
  matches.forEach((m, i) => (m.seqNo = i + 1));

  // 結果の脚本：序盤の巡を消化、現在の巡を試合中/呼出中、以降は待機
  const liveRound = 6;
  for (const m of matches) {
    if (m.round === null) continue;
    if (m.round < liveRound) {
      const [a, b] = pickScore(rng);
      m.legsA = a;
      m.legsB = b;
      m.winnerTeamId = a > b ? m.teamAId : m.teamBId;
      m.state = 'completed';
    } else if (m.round === liveRound) {
      // 一部を試合中、一部を呼出中
      m.state = rng() < 0.5 ? 'in_progress' : 'called';
    }
  }
  const played = matches.filter((m) => m.state === 'completed').length;

  // 順位（確定済みから計算）
  const resultsFor = (ids: TeamId[]): MatchResult[] =>
    matches
      .filter((m) => m.teamAId && m.teamBId && ids.includes(m.teamAId) && ids.includes(m.teamBId))
      .map((m) => ({
        teamA: m.teamAId ?? '',
        teamB: m.teamBId ?? '',
        legsA: m.legsA,
        legsB: m.legsB,
        status: m.state === 'completed' ? ('completed' as const) : ('pending' as const),
      }));

  const groups: Group[] = builds.map((b) => {
    const standings = computeStandings(b.teamIds, resultsFor(b.teamIds), toCriteria(DEFAULT_TIEBREAKERS), []);
    const cell = (rowTeam: TeamId, colTeam: TeamId): Match | null =>
      matches.find(
        (m) =>
          (m.teamAId === rowTeam && m.teamBId === colTeam) ||
          (m.teamAId === colTeam && m.teamBId === rowTeam),
      ) ?? null;
    return { name: b.name, teamIds: b.teamIds, standings, cell };
  });

  // 決勝トーナメントは「予選を全部消化した想定」の順位から作る（途中の同順位でシードが失敗しないように）。
  // 同順位は決定的に解消して各組の順位を一意にする（デモ用のサンプル）。
  const fullResultsFor = (ids: TeamId[]): MatchResult[] => {
    const rng2 = createRng(SEED + 999);
    return matches
      .filter((m) => m.teamAId && m.teamBId && ids.includes(m.teamAId) && ids.includes(m.teamBId))
      .map((m) => {
        const [a, b] = pickScore(rng2);
        return { teamA: m.teamAId ?? '', teamB: m.teamBId ?? '', legsA: a, legsB: b, status: 'completed' as const };
      });
  };
  const entryNoById = new Map(teams.map((t) => [t.id, t.entryNo]));
  const groupStandings: GroupStanding[] = builds.map((b) => {
    const rows = computeStandings(b.teamIds, fullResultsFor(b.teamIds), toCriteria(DEFAULT_TIEBREAKERS), []);
    const distinct = [...rows]
      .sort(
        (x, y) =>
          x.rank - y.rank ||
          y.legsWon - x.legsWon ||
          x.legsLost - y.legsLost ||
          (entryNoById.get(x.teamId) ?? 0) - (entryNoById.get(y.teamId) ?? 0),
      )
      .map((r, i) => ({ ...r, rank: i + 1, tied: false }));
    return { groupId: `grp-${b.name}`, name: b.name, rows: distinct };
  });
  const seeding = seedBracket(groupStandings, { advancePerGroup: 2, wildcards: 0, seeding: 'standard' }, createRng(SEED));
  const bracketRaw = buildBracket(seeding, { thirdPlace: true });
  const slotTeam = new Map<string, TeamId | null>();
  for (const m of bracketRaw) {
    slotTeam.set(`${m.key}:a`, m.teamA);
    slotTeam.set(`${m.key}:b`, m.teamB);
  }
  // 1回戦の最初の2試合だけ結果、1つ試合中
  const firstRound = bracketRaw.filter((m) => m.roundNo === 1);
  firstRound.forEach((m, i) => {
    if (i < 2 && m.teamA && m.teamB && m.nextMatchKey && m.nextSlot) {
      slotTeam.set(`${m.nextMatchKey}:${m.nextSlot}`, m.teamA);
    }
  });
  const roundLabelKo = (kind: string): string =>
    kind === 'final' ? '決勝' : kind === 'third_place' ? '3位決定戦' : kind === 'semi_final' ? '準決勝' : kind === 'quarter_final' ? '準々決勝' : '1回戦';
  const bracket: Match[] = bracketRaw.map((m, i) => {
    const a = slotTeam.get(`${m.key}:a`) ?? null;
    const b = slotTeam.get(`${m.key}:b`) ?? null;
    let state: MatchState = 'pending';
    let legsA: number | null = null;
    let legsB: number | null = null;
    let winner: TeamId | null = null;
    let board: string | null = null;
    if (m.roundNo === 1 && i < 2) {
      state = 'completed';
      legsA = 2;
      legsB = 1;
      winner = a;
    } else if (m.roundNo === 1 && i === 2) {
      state = 'in_progress';
      board = '1番台';
    }
    return {
      id: `ko-${m.key}`,
      seqNo: seq + i + 1,
      phase: 'knockout' as const,
      groupName: null,
      roundLabel: roundLabelKo(m.round.kind),
      teamAId: a,
      teamBId: b,
      teamA: teamName(a),
      teamB: teamName(b),
      legsA,
      legsB,
      winnerTeamId: winner,
      state,
      boardName: board,
      round: null,
      plannedAt: null,
    };
  });

  const boards: Board[] = [1, 2, 3, 4].map((n) => {
    const name = `${n}番台`;
    const current = matches.find((m) => m.state === 'in_progress' && m.boardName === name) ?? null;
    return { id: `board-${n}`, name, current, elapsedMin: current ? 6 + n : null };
  });

  // 自分のチーム（現在の巡に出ているチームにする）
  const myMatch = matches.find((m) => m.state === 'called' || m.state === 'in_progress');
  const myTeamId = myMatch?.teamAId ?? groups[0]?.teamIds[0] ?? 'team-1';

  cached = {
    tournamentName: '12月 ハウストーナメント',
    statusLabel: '予選進行中',
    notice: '2番台の調整中です。呼ばれたチームは1番台へお願いします。',
    slug: 'demo',
    updatedAt: '20:31:05',
    playedCount: played,
    totalCount: matches.length,
    boards,
    teams,
    teamName,
    groups,
    matches,
    bracket,
    timetableRounds: tt.rounds,
    endAt: fmtTime(tt.endAt),
    myTeamId,
    legsToWin: TARGET,
  };
  return cached;
}
