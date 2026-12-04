import { assert, DomainError } from '../errors';
import { at } from '../internal/at';
import type { Rng } from '../rng';
import { shuffle } from '../rng';
import type { GroupAssignment, GroupingConfig, TeamEntry } from '../types';

/**
 * チームをグループ（ロビン）に振り分ける（設計書 6.1）。
 *
 * - 人数の配分「均等」：先頭の (T mod G) 組を ⌈T/G⌉ 人、残りを ⌊T/G⌋ 人
 * - 人数の配分「上限まで詰める」：先頭から C 人ずつ
 * - 振り分け方：ランダム / レーティング順スネーク / エントリー順
 *
 * 返り値の teamIds の並びがロビン表の席順（group_teams.seat）になる。
 * G × C が参加数に足りなければ DomainError('group_capacity_exceeded', { shortage }) を投げる。
 */
export function assignGroups(
  teams: readonly TeamEntry[],
  config: GroupingConfig,
  rng: Rng,
): GroupAssignment[] {
  const { groupCount, capacity, distribution, assignMethod } = config;
  assert(Number.isInteger(groupCount) && groupCount >= 1, 'invalid_argument', {
    field: 'groupCount',
    value: groupCount,
  });
  assert(Number.isInteger(capacity) && capacity >= 1, 'invalid_argument', {
    field: 'capacity',
    value: capacity,
  });

  const total = teams.length;
  if (total > groupCount * capacity) {
    throw new DomainError('group_capacity_exceeded', {
      shortage: total - groupCount * capacity,
      total,
      groupCount,
      capacity,
    });
  }

  const sizes = groupSizes(total, groupCount, capacity, distribution);
  const ordered = orderTeams(teams, assignMethod, rng);
  const buckets: TeamEntry[][] = Array.from({ length: groupCount }, () => []);

  if (assignMethod === 'snake') {
    snakeSequence(sizes).forEach((groupIndex, i) => {
      at(buckets, groupIndex).push(at(ordered, i));
    });
  } else {
    let cursor = 0;
    sizes.forEach((size, groupIndex) => {
      buckets[groupIndex] = ordered.slice(cursor, cursor + size);
      cursor += size;
    });
  }

  return buckets.map((bucket, index) => ({
    index,
    teamIds: bucket.map((team) => team.id),
  }));
}

function groupSizes(
  total: number,
  groupCount: number,
  capacity: number,
  distribution: GroupingConfig['distribution'],
): number[] {
  if (distribution === 'fill') {
    // 先頭から上限まで詰める（例：26チーム・4組・上限7 → 7,7,7,5）
    let left = total;
    return Array.from({ length: groupCount }, () => {
      const size = Math.min(capacity, left);
      left -= size;
      return size;
    });
  }

  // 均等（例：26チーム・4組 → 7,7,6,6）
  const base = Math.floor(total / groupCount);
  const extra = total % groupCount;
  return Array.from({ length: groupCount }, (_, i) => (i < extra ? base + 1 : base));
}

function orderTeams(
  teams: readonly TeamEntry[],
  assignMethod: GroupingConfig['assignMethod'],
  rng: Rng,
): TeamEntry[] {
  const byEntryNo = [...teams].sort((a, b) => a.entryNo - b.entryNo);

  if (assignMethod === 'entry_order') return byEntryNo;
  if (assignMethod === 'random') return shuffle(byEntryNo, rng);

  // レーティング降順。未設定（null / undefined）は最弱として末尾、同値は受付番号順
  return byEntryNo.sort((a, b) => {
    const ra = a.rating ?? null;
    const rb = b.rating ?? null;
    if (ra !== rb) {
      if (ra === null) return 1;
      if (rb === null) return -1;
      return rb - ra;
    }
    return a.entryNo - b.entryNo;
  });
}

/**
 * スネークの配り先の並びを作る。
 * 往復しながら、満員になった組は飛ばす（設計書 6.1 の 8チーム2組 → 1,4,5,8 / 2,3,6,7）。
 * 最大人数ぶん往復すれば全組が埋まるので、ループは上限付きで回す。
 */
function snakeSequence(sizes: readonly number[]): number[] {
  const counts = new Array<number>(sizes.length).fill(0);
  const sequence: number[] = [];
  const sweeps = Math.max(0, ...sizes);

  for (let sweep = 0; sweep < sweeps; sweep++) {
    const forward = sweep % 2 === 0;
    for (let i = 0; i < sizes.length; i++) {
      const groupIndex = forward ? i : sizes.length - 1 - i;
      if (at(counts, groupIndex) >= at(sizes, groupIndex)) continue;
      counts[groupIndex] = at(counts, groupIndex) + 1;
      sequence.push(groupIndex);
    }
  }

  return sequence;
}
