/**
 * デモ版のサンプルデータ（NEXT_PUBLIC_DEMO=1・DB接続なし）。
 *
 * 対戦カード・ラウンド編成・順位・ブラケット・進行表は packages/domain の純粋関数で生成する。
 * 22チーム・4組（A=4 / B=5 / C=6 / D=7）・4台。A/B組は総当たり、C/D組は各3戦（当たらない相手は円の規則で固定）。
 * 引き分けは存在しない（2LEG先取）。ロビン表は ○勝ち／×負け／塗りつぶし＝対戦なし。
 */
import {
  buildBracket,
  buildPairs,
  buildRounds,
  buildTimetable,
  computeStandings,
  createRng,
  DEFAULT_TIEBREAKERS,
  seedBracket,
  toCriteria,
  type BracketMatch,
  type BracketSeeding,
  type GroupStanding,
  type MatchResult,
  type StandingRow,
  type TeamId,
} from '@darts/domain';
import type { SetupConfig } from './setup-store';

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

/** トーナメント表の1試合。Match に構造情報とシード表記を足したもの。 */
export interface BracketNode extends Match {
  /** ドメインの key（r1p0 / third） */
  bracketKey: string;
  roundNo: number;
  posInRound: number;
  nextMatchKey: string | null;
  nextSlot: 'a' | 'b' | null;
  isThirdPlace: boolean;
  isBye: boolean;
  /** 勝者が次へ進んだか（線をアクセントにするか） */
  decided: boolean;
  /** 各スロットのシード表記（A1 / B2 など）。空きスロットは null */
  seedA: string | null;
  seedB: string | null;
}

export interface Group {
  name: string;
  teamIds: TeamId[];
  standings: StandingRow[];
  cell: (rowTeam: TeamId, colTeam: TeamId) => Match | null;
  advance?: number;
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
  bracket: BracketNode[];
  bracket16: BracketNode[];
  seedLabel: (id: TeamId | null) => string;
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

interface SlotResult {
  readonly result?: readonly [number, number];
  readonly inProgress?: string;
}
interface MaterializeOpts {
  readonly scenario: Record<string, SlotResult>;
  readonly seqBase: number;
  readonly teamName: (id: TeamId | null) => string;
  readonly seedLabelById: Map<TeamId, string>;
}

function roundLabelKo(kind: string): string {
  return kind === 'final'
    ? '決勝'
    : kind === 'third_place'
      ? '3位決定戦'
      : kind === 'semi_final'
        ? '準決勝'
        : kind === 'quarter_final'
          ? '準々決勝'
          : '1回戦';
}

function advance(
  m: BracketMatch,
  winner: TeamId | null,
  loser: TeamId | null,
  slot: Map<string, TeamId | null>,
): void {
  if (winner && m.nextMatchKey && m.nextSlot) slot.set(`${m.nextMatchKey}:${m.nextSlot}`, winner);
  if (loser && m.loserNextMatchKey && m.loserNextSlot) {
    slot.set(`${m.loserNextMatchKey}:${m.loserNextSlot}`, loser);
  }
}

/** ドメインの BracketMatch にシナリオ（結果・試合中）を当てて表示用の BracketNode を作る。 */
function materializeBracket(raw: readonly BracketMatch[], opts: MaterializeOpts): BracketNode[] {
  const { scenario, seqBase, teamName, seedLabelById } = opts;
  const slot = new Map<string, TeamId | null>();
  for (const m of raw) {
    slot.set(`${m.key}:a`, m.teamA);
    slot.set(`${m.key}:b`, m.teamB);
  }
  const decided = new Map<string, { legsA: number | null; legsB: number | null; winner: TeamId | null }>();
  const rounds = [...new Set(raw.map((m) => m.roundNo))].sort((a, b) => a - b);
  for (const round of rounds) {
    for (const m of raw.filter((x) => x.roundNo === round)) {
      const a = slot.get(`${m.key}:a`) ?? null;
      const b = slot.get(`${m.key}:b`) ?? null;
      // BYE（buildBracket が walkover 済み）：勝者はすでに次へ入っている
      if (m.status === 'walkover' && m.winnerTeamId) {
        decided.set(m.key, { legsA: null, legsB: null, winner: m.winnerTeamId });
        continue;
      }
      const sc = scenario[m.key];
      if (sc?.result) {
        const [la, lb] = sc.result;
        const winner = la >= lb ? a : b;
        const loser = la >= lb ? b : a;
        decided.set(m.key, { legsA: la, legsB: lb, winner });
        advance(m, winner, loser, slot);
      }
    }
  }
  return raw.map((m, i) => {
    const a = slot.get(`${m.key}:a`) ?? null;
    const b = slot.get(`${m.key}:b`) ?? null;
    const d = decided.get(m.key);
    const sc = scenario[m.key];
    let state: MatchState = 'pending';
    let board: string | null = null;
    if (d && m.status === 'walkover') state = 'walkover';
    else if (d) state = 'completed';
    else if (sc?.inProgress) {
      state = 'in_progress';
      board = sc.inProgress;
    }
    return {
      id: `ko-${m.key}`,
      seqNo: seqBase + i + 1,
      phase: 'knockout',
      groupName: null,
      roundLabel: roundLabelKo(m.round.kind),
      teamAId: a,
      teamBId: b,
      teamA: teamName(a),
      teamB: teamName(b),
      legsA: d ? d.legsA : null,
      legsB: d ? d.legsB : null,
      winnerTeamId: d ? d.winner : null,
      state,
      boardName: board,
      round: null,
      plannedAt: null,
      bracketKey: m.key,
      roundNo: m.roundNo,
      posInRound: m.posInRound,
      nextMatchKey: m.nextMatchKey,
      nextSlot: m.nextSlot,
      isThirdPlace: m.isThirdPlace,
      isBye: m.isBye,
      decided: !!d && d.winner !== null,
      seedA: a ? (seedLabelById.get(a) ?? null) : null,
      seedB: b ? (seedLabelById.get(b) ?? null) : null,
    };
  });
}

function sample16Seeding(): BracketSeeding {
  const slots: (TeamId | null)[] = [];
  for (let i = 0; i < 16; i++) slots.push(`s${i}`);
  slots[1] = null; // r1p0 の相手＝BYE
  slots[3] = null; // r1p1 の相手＝BYE
  return { size: 16, slots, seeds: [], byeTeamIds: [] };
}

export function getSnapshot(): Snapshot {
  if (cached) return cached;

  const rng = createRng(SEED);
  const teams: Team[] = PAIR_NAMES.slice(0, 22).map((name, i) => ({
    id: `team-${i + 1}`,
    entryNo: i + 1,
    name,
    groupName: '',
  }));
  const nameById = new Map(teams.map((t) => [t.id, t.name]));
  const teamName = (id: TeamId | null): string => (id ? (nameById.get(id) ?? '—') : '勝者待ち');

  // 組の人数と対戦ルール。full=総当たり、mirror=裏（反対の端）とだけ当たらない（×＝バッテン）
  const GROUP_CONFIG = [
    { name: 'A', size: 4, mode: 'full' },   // 総当たり
    { name: 'B', size: 5, mode: 'full' },   // 総当たり
    { name: 'C', size: 6, mode: 'mirror' }, // 裏と当たらない（1-6 / 2-5 / 3-4）
    { name: 'D', size: 7, mode: 'mirror' }, // 裏と当たらない
  ] as const;

  interface GroupBuild {
    name: string;
    teamIds: TeamId[];
    rounds: (readonly [number, number])[][];
  }
  const builds: GroupBuild[] = [];
  let cursor = 0;
  GROUP_CONFIG.forEach((cfg, idx) => {
    const teamIds = teams.slice(cursor, cursor + cfg.size).map((t) => t.id);
    cursor += cfg.size;
    for (const id of teamIds) {
      const t = teams.find((x) => x.id === id);
      if (t) t.groupName = cfg.name;
    }
    // shuffleSeats:false で「当たらない相手」を席順の規則で固定（ランダムにしない）
    const pairs = buildPairs(teamIds.length, teamIds.length - 1, createRng(SEED + idx), {
      shuffleSeats: false,
      exclude: cfg.mode === 'mirror' ? 'mirror' : 'none',
    });
    builds.push({ name: cfg.name, teamIds, rounds: buildRounds(teamIds.length, pairs) });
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
    return { name: b.name, teamIds: b.teamIds, standings, cell, advance: 2 };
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

  // シード表記（A1 / B2 …）：各組の順位から。進出するのは各組1・2位。
  const seedLabelById = new Map<TeamId, string>();
  for (const gs of groupStandings) {
    for (const row of gs.rows) {
      if (row.rank <= 2) seedLabelById.set(row.teamId, `${gs.name}${row.rank}`);
    }
  }
  const seedLabel = (id: TeamId | null): string => (id ? (seedLabelById.get(id) ?? '') : '');

  // 本大会（8枠）：QF 全て終了、準決勝1 終了、準決勝2 試合中、決勝＋3決は待ち
  const bracket = materializeBracket(bracketRaw, {
    scenario: {
      r1p0: { result: [2, 0] }, r1p1: { result: [2, 1] },
      r1p2: { result: [2, 1] }, r1p3: { result: [2, 0] },
      r2p0: { result: [2, 1] },
      r2p1: { inProgress: '2番台' },
    },
    seqBase: seq,
    teamName,
    seedLabelById,
  });

  // サンプル（16枠・BYE 2）：勝ち上がりの赤い実線と優勝までを一通り見せる完結デモ（BYE表示も残す）
  const sample16 = buildBracket(sample16Seeding(), { thirdPlace: true });
  const seed16 = new Map<TeamId, string>();
  for (let i = 0; i < 16; i++) seed16.set(`s${i}`, `${i + 1}`);
  const bracket16 = materializeBracket(sample16, {
    scenario: {
      // 1回戦（r1p0/r1p1 は BYE。残り6試合）
      r1p2: { result: [3, 1] }, r1p3: { result: [3, 2] },
      r1p4: { result: [3, 0] }, r1p5: { result: [3, 2] },
      r1p6: { result: [3, 1] }, r1p7: { result: [1, 3] },
      // 準々決勝
      r2p0: { result: [3, 2] }, r2p1: { result: [2, 3] },
      r2p2: { result: [3, 1] }, r2p3: { result: [3, 0] },
      // 準決勝
      r3p0: { result: [3, 2] }, r3p1: { result: [1, 3] },
      // 決勝・3位決定戦
      r4p0: { result: [3, 2] },
      third: { result: [3, 1] },
    },
    seqBase: seq + 100,
    teamName: (id) => (id ? `シード${seed16.get(id) ?? ''}` : '勝者待ち'),
    seedLabelById: seed16,
  });

  const boards: Board[] = [1, 2, 3, 4].map((n) => {
    const name = `${n}番台`;
    const current = matches.find((m) => m.state === 'in_progress' && m.boardName === name) ?? null;
    return { id: `board-${n}`, name, current, elapsedMin: current ? 6 + n : null };
  });

  // 自分のチーム：トーナメント表の強調を見せたいので、進行中の決勝トーナメントに出ているチームにする
  const myBracketMatch = bracket.find((m) => m.state === 'in_progress' && m.teamAId);
  const myMatch = matches.find((m) => m.state === 'called' || m.state === 'in_progress');
  const myTeamId = myBracketMatch?.teamAId ?? myMatch?.teamAId ?? groups[0]?.teamIds[0] ?? 'team-1';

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
    bracket16,
    seedLabel,
    timetableRounds: tt.rounds,
    endAt: fmtTime(tt.endAt),
    myTeamId,
    legsToWin: TARGET,
  };
  return cached;
}


/**
 * 大会作成ウィザードの確定内容から Snapshot を組み立てる（デモ・予選前の状態）。
 * ロビン（複合）ごとにペアを並べ、総当たりの試合と進行表を作る。結果は未入力。
 */
export function buildFromConfig(cfg: SetupConfig): Snapshot {
  const robins: { name: string; advance: number }[] = [];
  let ri = 0;
  for (const b of cfg.blocks) {
    for (let r = 0; r < b.robins; r++) {
      robins.push({ name: String.fromCharCode(65 + ri), advance: b.advance });
      ri += 1;
    }
  }

  const teamsList: Team[] = [];
  const nameById = new Map<TeamId, string>();
  const groupTeamIds = new Map<number, TeamId[]>();
  cfg.pairs.forEach((pair, pi) => {
    const robinIndex = cfg.assignment[pi];
    if (robinIndex === undefined || robinIndex < 0 || robinIndex >= robins.length) return;
    const id = `p${pi}`;
    const nm = pair.players.map((x) => x.trim()).filter(Boolean).join(' / ') || `チーム${pi + 1}`;
    teamsList.push({ id, entryNo: pi + 1, name: nm, groupName: robins[robinIndex]!.name });
    nameById.set(id, nm);
    const arr = groupTeamIds.get(robinIndex) ?? [];
    arr.push(id);
    groupTeamIds.set(robinIndex, arr);
  });
  const teamName = (id: TeamId | null): string => (id ? (nameById.get(id) ?? '—') : '勝者待ち');

  // ロビンごとに総当たりの試合（未消化）
  const perGroup = robins.map((_, idx) => {
    const ids = groupTeamIds.get(idx) ?? [];
    if (ids.length < 2) return { ids, rounds: [] as (readonly [number, number])[][] };
    const pairs = buildPairs(ids.length, ids.length - 1, createRng(1000 + idx), { shuffleSeats: false });
    return { ids, rounds: buildRounds(ids.length, pairs) };
  });
  const maxRounds = perGroup.reduce((m, g) => Math.max(m, g.rounds.length), 0);
  const matches: Match[] = [];
  let seq = 0;
  for (let r = 0; r < maxRounds; r++) {
    perGroup.forEach((g, idx) => {
      for (const [sa, sb] of g.rounds[r] ?? []) {
        const a = g.ids[sa];
        const b = g.ids[sb];
        if (!a || !b) continue;
        seq += 1;
        matches.push({
          id: `m-${seq}`,
          seqNo: seq,
          phase: 'group',
          groupName: robins[idx]!.name,
          roundLabel: `第${r + 1}巡`,
          teamAId: a,
          teamBId: b,
          teamA: teamName(a),
          teamB: teamName(b),
          legsA: null,
          legsB: null,
          winnerTeamId: null,
          state: 'pending',
          boardName: null,
          round: null,
          plannedAt: null,
        });
      }
    });
  }

  const boardCount = Math.max(1, cfg.boards);
  const tt = buildTimetable(
    matches.map((m) => ({ id: m.id, teamA: m.teamAId ?? '', teamB: m.teamBId ?? '', groupId: m.groupName })),
    Array.from({ length: boardCount }, (_, i) => ({ id: `board-${i + 1}`, groupIds: null })),
    { startAt: Date.UTC(2026, 11, 6, 19, 30), minutesPerMatch: 12 },
  );
  const slotByMatch = new Map(tt.slots.map((slot) => [slot.matchId, slot]));
  for (const m of matches) {
    const slot = slotByMatch.get(m.id);
    if (slot) {
      m.round = slot.round;
      m.plannedAt = fmtTime(slot.plannedStartAt);
      m.roundLabel = `第${slot.round}巡`;
      m.boardName = `${slot.boardId.replace('board-', '')}番台`;
    }
  }
  matches.sort((a, b) => (a.round ?? 0) - (b.round ?? 0) || (a.boardName ?? '').localeCompare(b.boardName ?? ''));

  const groups: Group[] = robins
    .map((rb, idx) => {
      const ids = groupTeamIds.get(idx) ?? [];
      const standings = computeStandings(ids, [], toCriteria(DEFAULT_TIEBREAKERS), []);
      const cell = (rowTeam: TeamId, colTeam: TeamId): Match | null =>
        matches.find(
          (m) =>
            m.phase === 'group' &&
            m.groupName === rb.name &&
            ((m.teamAId === rowTeam && m.teamBId === colTeam) || (m.teamAId === colTeam && m.teamBId === rowTeam)),
        ) ?? null;
      return { name: rb.name, teamIds: ids, standings, cell, advance: rb.advance };
    })
    .filter((g) => g.teamIds.length > 0);

  const seedLabelById = new Map<TeamId, string>();
  groups.forEach((g) => g.teamIds.forEach((id, i) => seedLabelById.set(id, `${g.name}${i + 1}`)));
  const seedLabel = (id: TeamId | null): string => (id ? (seedLabelById.get(id) ?? '') : '');

  return {
    tournamentName: '新しい大会',
    statusLabel: '作成済み・予選前',
    notice: '組み合わせを確定しました。試合開始までお待ちください。',
    slug: 'demo',
    updatedAt: fmtTime(tt.slots[0]?.plannedStartAt ?? Date.UTC(2026, 11, 6, 19, 30)),
    playedCount: 0,
    totalCount: matches.length,
    boards: Array.from({ length: boardCount }, (_, i) => ({ id: `board-${i + 1}`, name: `${i + 1}番台`, current: null, elapsedMin: null })),
    teams: teamsList,
    teamName,
    groups,
    matches,
    bracket: [],
    bracket16: [],
    seedLabel,
    timetableRounds: tt.rounds,
    endAt: fmtTime(tt.endAt),
    myTeamId: teamsList[0]?.id ?? '',
    legsToWin: 2,
  };
}
