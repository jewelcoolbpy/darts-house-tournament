import { DomainError } from '../errors';
import { at, get } from '../internal/at';
import type {
  Criterion,
  DecidedBy,
  Direction,
  EffectiveCriterion,
  EffectiveCriterionKey,
  MatchResult,
  RankOverride,
  StandingRow,
  StandingsOptions,
  TeamId,
} from '../types';

/** 1試合の決着 */
interface Decision {
  readonly winner: TeamId | null;
  readonly isDraw: boolean;
  readonly legsA: number | null;
  readonly legsB: number | null;
}

interface Counters {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  legsWon: number;
  legsLost: number;
  scheduled: number;
}

/** 比較値を有理数で持つ（率の比較を浮動小数に頼らない） */
interface Rational {
  readonly num: number;
  readonly den: number;
}

const AGGREGATED_STATUSES: ReadonlySet<string> = new Set(['completed', 'walkover']);

function emptyCounters(): Counters {
  return { played: 0, wins: 0, losses: 0, draws: 0, legsWon: 0, legsLost: 0, scheduled: 0 };
}

/**
 * 順位を計算する（設計書 7.2〜7.6）。
 *
 * - 集計対象は確定済み（completed / walkover）の試合だけ。cancelled は集計も予定試合数も対象外
 * - グループ内で予定試合数が揃っていなければ wins/losses/legsWon/legsLost を率に自動置換する（7.2）
 * - criteria を順に適用し、差がついた塊ごとに次の項目へ進む。決着しなければ overrides（manual）
 * - 決着しなかったチームは同じ順位番号になり、次の順位は飛ばす（1,2,2,4）
 */
export function computeStandings(
  teams: readonly TeamId[],
  matches: readonly MatchResult[],
  criteria: readonly Criterion[],
  overrides: readonly RankOverride[],
  options: StandingsOptions = {},
): StandingRow[] {
  if (teams.length === 0) return [];

  const teamSet = new Set(teams);
  // 重複があると順位表に同じチームの行が複数できてしまう
  if (teamSet.size !== teams.length) {
    throw new DomainError('invalid_argument', { reason: 'duplicate_team' });
  }
  for (const override of overrides) {
    if (new Set(override.orderedTeamIds).size !== override.orderedTeamIds.length) {
      throw new DomainError('invalid_argument', {
        reason: 'invalid_rank_override',
        orderedTeamIds: override.orderedTeamIds,
      });
    }
  }
  const live = matches.filter((m) => m.status !== 'cancelled');
  const decisions = new Map<MatchResult, Decision>();
  for (const match of live) {
    decisions.set(match, decide(match));
  }

  const stats = new Map<TeamId, Counters>(teams.map((teamId) => [teamId, emptyCounters()]));

  for (const match of live) {
    const a = stats.get(match.teamA);
    const b = stats.get(match.teamB);
    if (a) a.scheduled++;
    if (b) b.scheduled++;
    if (!AGGREGATED_STATUSES.has(match.status)) continue;

    const decision = decisions.get(match);
    if (!decision) continue;
    if (a) applyDecision(a, decision, match.teamA, decision.legsA, decision.legsB);
    if (b) applyDecision(b, decision, match.teamB, decision.legsB, decision.legsA);
  }

  const scheduledCounts = teams.map((teamId) => stats.get(teamId)?.scheduled ?? 0);
  const rateSubstituted = new Set(scheduledCounts).size > 1;
  const effective = criteria.map(rateSubstituted ? substitute : asEffective);

  const decidedBy = new Map<TeamId, DecidedBy>();
  const relevant = live.filter(
    (m) => AGGREGATED_STATUSES.has(m.status) && teamSet.has(m.teamA) && teamSet.has(m.teamB),
  );

  return assignRanks(resolve([...teams], 0));

  // ---------------------------------------------------------------- 内部関数

  /** 並んだチーム集合 tied を effective[index] 以降の項目で順序付けする（設計書 7.4） */
  function resolve(tied: readonly TeamId[], index: number): TeamId[][] {
    if (tied.length <= 1) return [[...tied]];
    if (index >= effective.length) return applyOverrides(tied);

    const criterion = effective[index];
    if (!criterion) return [[...tied]];

    const buckets =
      criterion.key === 'headToHead'
        ? splitByHeadToHead(tied)
        : splitByValue(tied, criterion.key, criterion.direction);

    if (buckets.length <= 1) return resolve(tied, index + 1);

    return buckets.flatMap((bucket) => {
      if (bucket.length === 1) {
        decidedBy.set(at(bucket, 0), criterion.key);
        return [bucket];
      }
      return resolve(bucket, index + 1);
    });
  }

  function splitByValue(
    tied: readonly TeamId[],
    key: EffectiveCriterionKey,
    direction: Direction,
  ): TeamId[][] {
    return bucketize(
      tied.map((teamId) => ({ teamId, value: metric(get(stats, teamId), key) })),
      direction,
    );
  }

  /** 設計書 7.3 直接対決（ミニリーグ。内部で再帰する） */
  function splitByHeadToHead(tied: readonly TeamId[]): TeamId[][] {
    const members = new Set(tied);
    const inner = relevant.filter((m) => members.has(m.teamA) && members.has(m.teamB));

    const complete = isCompleteMiniLeague(tied, inner);
    if (!complete && options.allowIncompleteHeadToHead !== true) {
      // 不完全なミニリーグは既定では使わず次の項目へ進む
      return [[...tied]];
    }

    const mini = new Map<TeamId, Counters>(tied.map((teamId) => [teamId, emptyCounters()]));
    for (const match of inner) {
      const decision = get(decisions, match);
      applyDecision(get(mini, match.teamA), decision, match.teamA, decision.legsA, decision.legsB);
      applyDecision(get(mini, match.teamB), decision, match.teamB, decision.legsB, decision.legsA);
    }

    // 完全なら「ミニリーグ内の勝数 → LEG差」、不完全なら「勝率 → 1試合あたりLEG差」
    const keys: readonly EffectiveCriterionKey[] = complete
      ? ['wins', 'legDiff']
      : ['winRate', 'legDiff'];

    let buckets: TeamId[][] = [[...tied]];
    for (const key of keys) {
      const perMatch = !complete && key === 'legDiff';
      const valued = tied.map((teamId) => {
        const counters = get(mini, teamId);
        return {
          teamId,
          value: perMatch
            ? { num: legDiffOf(counters), den: counters.played }
            : metric(counters, key),
        };
      });
      buckets = bucketize(valued, 'higher');
      if (buckets.length > 1) break;
    }

    if (buckets.length <= 1) return [[...tied]];

    // 一部だけ抜け出した場合、残ったチーム同士でもう一度直接対決を見る（再帰）
    return buckets.flatMap((bucket) => (bucket.length > 1 ? splitByHeadToHead(bucket) : [bucket]));
  }

  /** 設計書 7.5 抽選・管理者決定。並んだチーム全員を含む override だけ使う */
  function applyOverrides(tied: readonly TeamId[]): TeamId[][] {
    const override = overrides.find((o) => {
      const ids = new Set(o.orderedTeamIds);
      return tied.every((teamId) => ids.has(teamId));
    });
    if (!override) return [[...tied]];

    const members = new Set(tied);
    return override.orderedTeamIds
      .filter((teamId) => members.has(teamId))
      .map((teamId) => {
        decidedBy.set(teamId, 'manual');
        return [teamId];
      });
  }

  function assignRanks(groups: readonly TeamId[][]): StandingRow[] {
    const rows: StandingRow[] = [];
    let rank = 1;
    for (const group of groups) {
      const tied = group.length > 1;
      for (const teamId of group) {
        const counters = get(stats, teamId);
        rows.push({
          teamId,
          rank,
          played: counters.played,
          wins: counters.wins,
          losses: counters.losses,
          draws: counters.draws,
          legsWon: counters.legsWon,
          legsLost: counters.legsLost,
          legDiff: legDiffOf(counters),
          winRate: toNumber(metric(counters, 'winRate')),
          legRate: toNumber(metric(counters, 'legRate')),
          remaining: Math.max(counters.scheduled - counters.played, 0),
          decidedBy: tied ? null : (decidedBy.get(teamId) ?? null),
          tied,
          rateSubstituted,
        });
      }
      rank += group.length;
    }
    return rows;
  }
}

// ---------------------------------------------------------------- ヘルパー

/** 並んだチーム同士の全ペアに確定済みの試合があるか（設計書 7.3） */
function isCompleteMiniLeague(tied: readonly TeamId[], inner: readonly MatchResult[]): boolean {
  const played = new Set<string>();
  for (const match of inner) {
    played.add(pairKey(match.teamA, match.teamB));
  }
  for (let i = 0; i < tied.length; i++) {
    for (let j = i + 1; j < tied.length; j++) {
      if (!played.has(pairKey(at(tied, i), at(tied, j)))) return false;
    }
  }
  return true;
}

function decide(match: MatchResult): Decision {
  const { teamA, teamB, legsA, legsB, winnerTeamId } = match;

  if (winnerTeamId !== undefined && winnerTeamId !== null) {
    if (winnerTeamId !== teamA && winnerTeamId !== teamB) {
      throw new DomainError('invalid_match_result', {
        reason: 'winner_not_in_match',
        winnerTeamId,
      });
    }
    return { winner: winnerTeamId, isDraw: false, legsA, legsB };
  }

  if (typeof legsA === 'number' && typeof legsB === 'number') {
    if (legsA === legsB) return { winner: null, isDraw: true, legsA, legsB };
    return { winner: legsA > legsB ? teamA : teamB, isDraw: false, legsA, legsB };
  }

  if (AGGREGATED_STATUSES.has(match.status)) {
    throw new DomainError('invalid_match_result', { reason: 'undecidable', teamA, teamB });
  }
  return { winner: null, isDraw: false, legsA, legsB };
}

function applyDecision(
  counters: Counters,
  decision: Decision,
  teamId: TeamId,
  own: number | null,
  opponent: number | null,
): void {
  counters.played++;
  if (decision.isDraw) counters.draws++;
  else if (decision.winner === teamId) counters.wins++;
  else counters.losses++;

  // LEGが両方わかる試合だけ LEG集計に入れる（不戦勝では null のことがある）
  if (typeof own === 'number' && typeof opponent === 'number') {
    counters.legsWon += own;
    counters.legsLost += opponent;
  }
}

function legDiffOf(counters: Counters): number {
  return counters.legsWon - counters.legsLost;
}

/** 設計書 7.1 / 7.2 の比較値。率は有理数のまま返す */
function metric(c: Counters, key: EffectiveCriterionKey): Rational {
  switch (key) {
    case 'wins':
      return { num: c.wins, den: 1 };
    case 'losses':
      return { num: c.losses, den: 1 };
    case 'legsWon':
      return { num: c.legsWon, den: 1 };
    case 'legsLost':
      return { num: c.legsLost, den: 1 };
    case 'legDiff':
      return { num: c.legsWon - c.legsLost, den: 1 };
    case 'winRate':
      return { num: 2 * c.wins + c.draws, den: 2 * c.played };
    case 'lossRate':
      return { num: 2 * c.losses + c.draws, den: 2 * c.played };
    case 'legRate':
      return { num: c.legsWon, den: c.legsWon + c.legsLost };
    case 'stats':
    case 'headToHead':
      // stats は F-506 未実装のため差がつかない。headToHead は専用処理
      return { num: 0, den: 1 };
  }
}

function toNumber(value: Rational): number {
  return value.den === 0 ? 0 : value.num / value.den;
}

/** 分母0は値0として扱う（設計書 7.1：played=0 なら勝率0） */
function compareRational(a: Rational, b: Rational): number {
  if (a.den === 0 || b.den === 0) return toNumber(a) - toNumber(b);
  return a.num * b.den - b.num * a.den;
}

/** 値で塊に分ける。同値のチームは入力順を保つ */
function bucketize(
  valued: readonly { teamId: TeamId; value: Rational }[],
  direction: Direction,
): TeamId[][] {
  const indexed = valued.map((entry, index) => ({ ...entry, index }));
  indexed.sort((x, y) => {
    const diff = compareRational(x.value, y.value);
    if (diff !== 0) return direction === 'higher' ? -diff : diff;
    return x.index - y.index;
  });

  const buckets: TeamId[][] = [];
  let currentValue: Rational | null = null;
  for (const entry of indexed) {
    if (currentValue !== null && compareRational(currentValue, entry.value) === 0) {
      at(buckets, buckets.length - 1).push(entry.teamId);
      continue;
    }
    buckets.push([entry.teamId]);
    currentValue = entry.value;
  }
  return buckets;
}

function pairKey(a: TeamId, b: TeamId): string {
  return a < b ? `${a} ${b}` : `${b} ${a}`;
}

function asEffective(criterion: Criterion): EffectiveCriterion {
  return { key: criterion.key, direction: criterion.direction };
}

/**
 * 設計書 7.2 の自動置換。
 * 予定試合数が不揃いなとき、実数の項目を率に置き換える。
 * legsLost は「少ない方が上」だが legRate は「高い方が上」なので比較方向も入れ替える。
 */
function substitute(criterion: Criterion): EffectiveCriterion {
  switch (criterion.key) {
    case 'wins':
      return { key: 'winRate', direction: 'higher' };
    case 'losses':
      return { key: 'lossRate', direction: 'lower' };
    case 'legsWon':
    case 'legsLost':
      return { key: 'legRate', direction: 'higher' };
    default:
      return asEffective(criterion);
  }
}
