import { assert, DomainError } from '../errors';
import { at, get } from '../internal/at';
import type { Rng } from '../rng';
import { shuffle } from '../rng';
import type {
  BracketSeeding,
  GroupStanding,
  SeedConfig,
  SeedEntry,
  StandingRow,
  TeamId,
} from '../types';

/** 枠番号の標準順序（設計書 8.3）。S=8 なら [1,8,4,5,2,7,3,6]（枠の順に入るシード番号） */
export function standardBracketOrder(size: number): number[] {
  assert(isPowerOfTwo(size) && size >= 2, 'invalid_argument', { field: 'size', value: size });
  let order = [1, 2];
  while (order.length < size) {
    const total = order.length * 2;
    const next: number[] = [];
    for (const seedNo of order) {
      next.push(seedNo, total + 1 - seedNo);
    }
    order = next;
  }
  return order;
}

/** 2つの枠（0始まり）が当たるラウンド（設計書 8.3） */
export function meetingRound(p: number, q: number): number {
  const xor = p ^ q;
  if (xor === 0) return 0;
  return 31 - Math.clz32(xor) + 1;
}

interface Candidate {
  readonly teamId: TeamId;
  readonly groupId: string;
  readonly groupName: string;
  readonly groupRank: number;
  readonly row: StandingRow;
}

/**
 * 決勝トーナメントのシードと枠を決める（設計書 8.1〜8.4）。
 *
 * - 進出数 Q = G × M + W、枠 S は Q 以上の最小の2のべき乗。S − Q が BYE
 * - 帯（tier）は「各組1位」「各組2位」…最後にワイルドカード。帯内の順序は 8.2 の率比較
 * - 帯が占めるシード番号は連番なので、空きシードは必ず末尾になり BYE は上位シードに入る（8.1）
 * - 帯内の枠は「既配置の同組チームと当たるラウンドが最も遅くなる枠」を選ぶ（8.3）。
 *   そのうえで1回戦の同組対戦が残る場合は、同じ帯の中だけで入れ替えて解消を試みる
 */
export function seedBracket(
  groups: readonly GroupStanding[],
  config: SeedConfig,
  rng: Rng,
): BracketSeeding {
  const { advancePerGroup: perGroup, wildcards, seeding } = config;
  assert(groups.length >= 1, 'invalid_argument', { field: 'groups', value: groups.length });
  assert(Number.isInteger(perGroup) && perGroup >= 1, 'invalid_argument', {
    field: 'advancePerGroup',
    value: perGroup,
  });
  assert(Number.isInteger(wildcards) && wildcards >= 0, 'invalid_argument', {
    field: 'wildcards',
    value: wildcards,
  });

  // 同じチームが複数グループに入っていると、1チームが複数枠に配置されてしまう
  const allTeamIds = groups.flatMap((group) => group.rows.map((row) => row.teamId));
  assert(new Set(allTeamIds).size === allTeamIds.length, 'invalid_argument', {
    reason: 'duplicate_team_across_groups',
  });

  for (const group of groups) {
    validateGroup(group, perGroup, wildcards);
  }

  // 帯ごとの候補（各組の t 位）
  const tiers: Candidate[][] = [];
  for (let rankIndex = 0; rankIndex < perGroup; rankIndex++) {
    const tier = groups
      .map((group) => candidateAt(group, rankIndex))
      .filter((c): c is Candidate => c !== null);
    tiers.push(sortCandidates(tier));
  }

  // ワイルドカード：各組 M+1 位から同じ比較で上位 W（設計書 8.1 / 8.2）
  if (wildcards > 0) {
    const pool = groups
      .map((group) => candidateAt(group, perGroup))
      .filter((c): c is Candidate => c !== null);
    assert(pool.length >= wildcards, 'not_enough_teams', {
      reason: 'wildcard_pool',
      available: pool.length,
      wildcards,
    });
    tiers.push(sortCandidates(pool).slice(0, wildcards));
  }

  const ordered = tiers.flat();
  const size = bracketSize(ordered.length);
  const tierOfSeedIndex = tiers.flatMap((tier, tierIndex) => tier.map(() => tierIndex + 1));

  if (seeding === 'manual') {
    return {
      size,
      slots: new Array<TeamId | null>(size).fill(null),
      seeds: ordered.map((candidate, index) => ({
        seedNo: index + 1,
        teamId: candidate.teamId,
        groupId: candidate.groupId,
        groupRank: candidate.groupRank,
        tier: at(tierOfSeedIndex, index),
        isWildcard: at(tierOfSeedIndex, index) > perGroup,
        slot: null,
      })),
      byeTeamIds: [],
    };
  }

  const assignment =
    seeding === 'cross'
      ? assignCross(groups, perGroup, wildcards, size)
      : assignByTier(ordered, tiers, slotIndexBySeedNo(size), seeding === 'lottery' ? rng : null);

  return finish(ordered, tierOfSeedIndex, perGroup, size, assignment);
}

// ---------------------------------------------------------------- 入力検証

function validateGroup(group: GroupStanding, perGroup: number, wildcards: number): void {
  const rows = group.rows;
  assert(rows.length >= perGroup, 'not_enough_teams', {
    groupId: group.groupId,
    available: rows.length,
    needed: perGroup,
  });

  const teamIds = new Set(rows.map((row) => row.teamId));
  assert(teamIds.size === rows.length, 'invalid_argument', {
    reason: 'duplicate_team',
    groupId: group.groupId,
  });

  // 進出ライン（とWC候補ライン）に未決着の同順位が残っていたら生成しない（設計書 7.5）
  const limit = Math.min(wildcards > 0 ? perGroup + 1 : perGroup, rows.length - 1);
  for (let i = 0; i < limit; i++) {
    const current = at(rows, i);
    const next = at(rows, i + 1);
    if (current.rank === next.rank) {
      throw new DomainError('unresolved_tie', {
        groupId: group.groupId,
        rank: current.rank,
        teamIds: [current.teamId, next.teamId],
      });
    }
  }
}

function candidateAt(group: GroupStanding, index: number): Candidate | null {
  const row = group.rows[index];
  if (!row) return null;
  return {
    teamId: row.teamId,
    groupId: group.groupId,
    groupName: group.name,
    groupRank: row.rank,
    row,
  };
}

// ---------------------------------------------------------------- 8.2 率比較

/**
 * 設計書 8.2：勝率 → 1試合あたりLEG差 → LEG取得率 → 組の名前順。
 * 最後の決定打として組内順位も見る（同一組から同じ比較値のチームが出る場合のため）。
 */
function sortCandidates(candidates: readonly Candidate[]): Candidate[] {
  return [...candidates].sort((a, b) => {
    const byWinRate = compareRate(
      rateOf(a.row, 'winRate'),
      rateOf(b.row, 'winRate'),
    );
    if (byWinRate !== 0) return -byWinRate;

    const byLegDiff = compareRate(
      rateOf(a.row, 'legDiffPerMatch'),
      rateOf(b.row, 'legDiffPerMatch'),
    );
    if (byLegDiff !== 0) return -byLegDiff;

    const byLegRate = compareRate(rateOf(a.row, 'legRate'), rateOf(b.row, 'legRate'));
    if (byLegRate !== 0) return -byLegRate;

    // 設計書 8.2：ここまで並んだら組の名前順。同名は入力順（Array.sort は安定）
    if (a.groupName === b.groupName) return 0;
    return a.groupName < b.groupName ? -1 : 1;
  });
}

interface Rate {
  readonly num: number;
  readonly den: number;
}

function rateOf(row: StandingRow, key: 'winRate' | 'legDiffPerMatch' | 'legRate'): Rate {
  switch (key) {
    case 'winRate':
      return { num: 2 * row.wins + row.draws, den: 2 * row.played };
    case 'legDiffPerMatch':
      return { num: row.legsWon - row.legsLost, den: row.played };
    case 'legRate':
      return { num: row.legsWon, den: row.legsWon + row.legsLost };
  }
}

function compareRate(a: Rate, b: Rate): number {
  if (a.den === 0 || b.den === 0) {
    const left = a.den === 0 ? 0 : a.num / a.den;
    const right = b.den === 0 ? 0 : b.num / b.den;
    return left - right;
  }
  return a.num * b.den - b.num * a.den;
}

// ---------------------------------------------------------------- 枠の割当

function bracketSize(entries: number): number {
  let size = 2;
  while (size < entries) size *= 2;
  return size;
}

function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}

/** シード番号（1始まり）→ 枠番号（0始まり） */
function slotIndexBySeedNo(size: number): number[] {
  const order = standardBracketOrder(size);
  const result = new Array<number>(size + 1).fill(0);
  order.forEach((seedNo, slot) => {
    result[seedNo] = slot;
  });
  return result;
}

/** 帯ごとに枠を決める。lottery のときは候補順をシャッフルする */
function assignByTier(
  ordered: readonly Candidate[],
  tiers: readonly Candidate[][],
  slotForSeedNo: readonly number[],
  rng: Rng | null,
): (TeamId | null)[] {
  const size = slotForSeedNo.length - 1;
  let bestSlots: (TeamId | null)[] = new Array<TeamId | null>(size).fill(null);
  let bestScore: Score | null = null;
  const attempts = rng ? 50 : 1;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const slots = new Array<TeamId | null>(size).fill(null);
    const groupOfSlot = new Map<number, string>();
    let seedNo = 0;

    for (const tier of tiers) {
      const tierSeedNos: number[] = [];
      for (let i = 0; i < tier.length; i++) tierSeedNos.push(seedNo + i + 1);
      const free = new Set(tierSeedNos.map((no) => at(slotForSeedNo, no)));
      const members = rng ? shuffle(tier, rng) : tier;

      for (const candidate of members) {
        const slot = pickSlot(free, tierSeedNos, slotForSeedNo, groupOfSlot, candidate, size, rng);
        free.delete(slot);
        slots[slot] = candidate.teamId;
        groupOfSlot.set(slot, candidate.groupId);
      }
      seedNo += tier.length;
    }

    repairRoundOneConflicts(slots, tiers, slotForSeedNo);
    const score = scoreOf(slots, ordered);
    if (bestScore === null || isBetterScore(score, bestScore)) {
      bestSlots = slots;
      bestScore = score;
    }
    if (score.conflicts === 0) break;
  }

  return bestSlots;
}

/** 設計書 8.3：同組チームとの meetingRound 最小値が最大になる枠。同点は標準順序で先の枠 */
function pickSlot(
  free: ReadonlySet<number>,
  tierSeedNos: readonly number[],
  slotForSeedNo: readonly number[],
  groupOfSlot: ReadonlyMap<number, string>,
  candidate: Candidate,
  size: number,
  rng: Rng | null,
): number {
  const sameGroupSlots = [...groupOfSlot.entries()]
    .filter(([, groupId]) => groupId === candidate.groupId)
    .map(([slot]) => slot);

  // 標準順序（シード番号の小さい枠）から見る。lottery でも候補の評価順は固定でよい
  const candidates = tierSeedNos
    .map((no) => at(slotForSeedNo, no))
    .filter((slot) => free.has(slot));

  let bestSlot = at(candidates, 0);
  let bestValue = -1;
  for (const slot of candidates) {
    const value =
      sameGroupSlots.length === 0
        ? Math.log2(size) + 1
        : Math.min(...sameGroupSlots.map((other) => meetingRound(slot, other)));
    if (value > bestValue) {
      bestValue = value;
      bestSlot = slot;
    }
  }
  if (rng !== null && sameGroupSlots.length === 0) {
    // 抽選方式では、制約に関係しない枠はランダムに選ぶ
    bestSlot = at(candidates, Math.floor(rng() * candidates.length));
  }
  return bestSlot;
}

interface Score {
  readonly conflicts: number;
  readonly minMeetingSum: number;
}

/** 1回戦で同組が当たっている組数と、同組対戦の遅さの合計 */
function scoreOf(slots: readonly (TeamId | null)[], ordered: readonly Candidate[]): Score {
  const groupOf = new Map<TeamId, string>(ordered.map((c) => [c.teamId, c.groupId]));
  let conflicts = 0;
  for (let i = 0; i < slots.length; i += 2) {
    const a = slots[i];
    const b = slots[i + 1];
    if (!a || !b) continue;
    if (groupOf.get(a) === groupOf.get(b)) conflicts++;
  }

  let minMeetingSum = 0;
  const slotOf = new Map<TeamId, number>();
  slots.forEach((teamId, slot) => {
    if (teamId !== null) slotOf.set(teamId, slot);
  });
  for (const group of new Set(groupOf.values())) {
    const slotsOfGroup = [...slotOf.entries()]
      .filter(([teamId]) => groupOf.get(teamId) === group)
      .map(([, slot]) => slot);
    for (let i = 0; i < slotsOfGroup.length; i++) {
      for (let j = i + 1; j < slotsOfGroup.length; j++) {
        minMeetingSum += meetingRound(at(slotsOfGroup, i), at(slotsOfGroup, j));
      }
    }
  }
  return { conflicts, minMeetingSum };
}

function isBetterScore(a: Score, b: Score): boolean {
  if (a.conflicts !== b.conflicts) return a.conflicts < b.conflicts;
  return a.minMeetingSum > b.minMeetingSum;
}

/**
 * 1回戦の同組対戦が残っていたら、同じ帯の中だけで入れ替えて解消を試みる。
 * 帯の枠集合は変えないので、BYE の割当（上位シード）は保たれる。
 * 1つのグループからしか進出していない場合など、解消できない構成では現状を返す。
 */
function repairRoundOneConflicts(
  slots: (TeamId | null)[],
  tiers: readonly Candidate[][],
  slotForSeedNo: readonly number[],
): void {
  const ordered = tiers.flat();
  const slotsOfTier: number[][] = [];
  let seedNo = 0;
  for (const tier of tiers) {
    const list: number[] = [];
    for (let i = 0; i < tier.length; i++) {
      list.push(at(slotForSeedNo, seedNo + i + 1));
    }
    slotsOfTier.push(list.sort((a, b) => a - b));
    seedNo += tier.length;
  }

  for (let pass = 0; pass < slots.length; pass++) {
    let current = scoreOf(slots, ordered);
    if (current.conflicts === 0) return;

    let improved = false;
    for (const tierSlots of slotsOfTier) {
      for (const from of tierSlots) {
        for (const to of tierSlots) {
          if (from >= to) continue;
          const a = slots[from] ?? null;
          const b = slots[to] ?? null;
          slots[from] = b;
          slots[to] = a;
          const next = scoreOf(slots, ordered);
          if (isBetterScore(next, current)) {
            current = next;
            improved = true;
          } else {
            slots[from] = a;
            slots[to] = b;
          }
        }
      }
    }
    if (!improved) return;
  }
}

/** 設計書 8.4 クロス固定。例（4組×上位2）が定義されている構成だけ対応する */
function assignCross(
  groups: readonly GroupStanding[],
  perGroup: number,
  wildcards: number,
  size: number,
): (TeamId | null)[] {
  const groupCount = groups.length;
  const supported =
    perGroup === 2 && wildcards === 0 && groupCount % 2 === 0 && size === groupCount * 2;
  if (!supported) {
    throw new DomainError('unsupported_seeding', {
      seeding: 'cross',
      reason: 'only_two_advance_even_groups',
      groupCount,
      perGroup,
      wildcards,
    });
  }

  const slots = new Array<TeamId | null>(size).fill(null);
  const half = size / 2;
  for (let pair = 0; pair < groupCount / 2; pair++) {
    const x = at(groups, pair * 2).rows;
    const y = at(groups, pair * 2 + 1).rows;
    slots[pair * 2] = at(x, 0).teamId;
    slots[pair * 2 + 1] = at(y, 1).teamId;
    slots[half + pair * 2] = at(y, 0).teamId;
    slots[half + pair * 2 + 1] = at(x, 1).teamId;
  }
  return slots;
}

function finish(
  ordered: readonly Candidate[],
  tierOfSeedIndex: readonly number[],
  perGroup: number,
  size: number,
  slots: readonly (TeamId | null)[],
): BracketSeeding {
  const slotOf = new Map<TeamId, number>();
  slots.forEach((teamId, slot) => {
    if (teamId !== null) slotOf.set(teamId, slot);
  });

  const seeds: SeedEntry[] = ordered.map((candidate, index) => ({
    seedNo: index + 1,
    teamId: candidate.teamId,
    groupId: candidate.groupId,
    groupRank: candidate.groupRank,
    tier: at(tierOfSeedIndex, index),
    isWildcard: at(tierOfSeedIndex, index) > perGroup,
    slot: slotOf.get(candidate.teamId) ?? null,
  }));

  // BYE：1回戦の相手枠が空いているチーム
  const byeTeamIds: TeamId[] = [];
  for (let i = 0; i < size; i += 2) {
    const present = [at(slots, i), at(slots, i + 1)].filter((id): id is TeamId => id !== null);
    if (present.length === 1) byeTeamIds.push(at(present, 0));
  }

  const seedNoByTeam = new Map(seeds.map((seed) => [seed.teamId, seed.seedNo]));
  byeTeamIds.sort((x, y) => get(seedNoByTeam, x) - get(seedNoByTeam, y));

  return { size, slots: [...slots], seeds, byeTeamIds };
}
