import { describe, expect, it } from 'vitest';

import { DomainError } from '../errors';
import { createRng } from '../rng';
import type { TeamEntry } from '../types';
import { assignGroups } from './assignGroups';

function entries(count: number, ratings?: readonly number[]): TeamEntry[] {
  return Array.from({ length: count }, (_, i) => {
    const rating = ratings?.[i];
    return rating === undefined
      ? { id: `t${i + 1}`, entryNo: i + 1 }
      : { id: `t${i + 1}`, entryNo: i + 1, rating };
  });
}

describe('assignGroups（設計書 6.1）', () => {
  it('26チーム・4組・均等 → 7, 7, 6, 6', () => {
    const groups = assignGroups(
      entries(26),
      { groupCount: 4, capacity: 7, distribution: 'even', assignMethod: 'entry_order' },
      createRng(1),
    );
    expect(groups.map((g) => g.teamIds.length)).toEqual([7, 7, 6, 6]);
  });

  it('26チーム・4組・上限6 → エラー（あと2チーム入らない）', () => {
    const run = () =>
      assignGroups(
        entries(26),
        { groupCount: 4, capacity: 6, distribution: 'even', assignMethod: 'entry_order' },
        createRng(1),
      );
    expect(run).toThrow(DomainError);
    try {
      run();
    } catch (error) {
      expect((error as DomainError).code).toBe('group_capacity_exceeded');
      expect((error as DomainError).details).toMatchObject({ shortage: 2 });
    }
  });

  it('スネーク・8チーム・2組 → レーティング順 1,4,5,8 / 2,3,6,7', () => {
    const groups = assignGroups(
      entries(8, [80, 70, 60, 50, 40, 30, 20, 10]),
      { groupCount: 2, capacity: 4, distribution: 'even', assignMethod: 'snake' },
      createRng(1),
    );
    expect(groups[0]?.teamIds).toEqual(['t1', 't4', 't5', 't8']);
    expect(groups[1]?.teamIds).toEqual(['t2', 't3', 't6', 't7']);
  });

  it('「上限まで詰める」は先頭からC人ずつ（26チーム・4組・上限7 → 7,7,7,5）', () => {
    const groups = assignGroups(
      entries(26),
      { groupCount: 4, capacity: 7, distribution: 'fill', assignMethod: 'entry_order' },
      createRng(1),
    );
    expect(groups.map((g) => g.teamIds.length)).toEqual([7, 7, 7, 5]);
  });

  it('エントリー順は受付番号の昇順に並ぶ', () => {
    const groups = assignGroups(
      entries(4),
      { groupCount: 2, capacity: 3, distribution: 'even', assignMethod: 'entry_order' },
      createRng(1),
    );
    expect(groups[0]?.teamIds).toEqual(['t1', 't2']);
    expect(groups[1]?.teamIds).toEqual(['t3', 't4']);
  });

  it('ランダムは同じシードなら同じ結果（再現可能）', () => {
    const config = {
      groupCount: 3,
      capacity: 5,
      distribution: 'even' as const,
      assignMethod: 'random' as const,
    };
    const first = assignGroups(entries(12), config, createRng(777));
    const second = assignGroups(entries(12), config, createRng(777));
    expect(first).toEqual(second);
    expect(first.map((g) => g.teamIds.length)).toEqual([4, 4, 4]);
  });

  it('スネークでレーティング未設定のチームは最弱として扱う', () => {
    const teams: TeamEntry[] = [
      { id: 't1', entryNo: 1, rating: 50 },
      { id: 't2', entryNo: 2, rating: null },
      { id: 't3', entryNo: 3, rating: 70 },
      { id: 't4', entryNo: 4 },
    ];
    const groups = assignGroups(
      teams,
      { groupCount: 2, capacity: 2, distribution: 'even', assignMethod: 'snake' },
      createRng(1),
    );
    // レーティング順: t3(70) > t1(50) > t2(null) > t4(null, 受付番号が後)
    // スネークなので 1位・4位 / 2位・3位（設計書 6.1 の 8チーム2組の例と同じ規則）
    expect(groups[0]?.teamIds).toEqual(['t3', 't4']);
    expect(groups[1]?.teamIds).toEqual(['t1', 't2']);
  });

  it('「上限まで詰める」で空の組ができる構成も仕様どおり返す', () => {
    const groups = assignGroups(
      entries(10),
      { groupCount: 4, capacity: 6, distribution: 'fill', assignMethod: 'entry_order' },
      createRng(1),
    );
    expect(groups.map((g) => g.teamIds.length)).toEqual([6, 4, 0, 0]);
  });

  it('スネークでも「上限まで詰める」の人数配分に従う', () => {
    const groups = assignGroups(
      entries(10, [100, 90, 80, 70, 60, 50, 40, 30, 20, 10]),
      { groupCount: 2, capacity: 6, distribution: 'fill', assignMethod: 'snake' },
      createRng(1),
    );
    expect(groups.map((g) => g.teamIds.length)).toEqual([6, 4]);
  });

  it('組数が範囲外なら例外', () => {
    expect(() =>
      assignGroups(
        entries(4),
        { groupCount: 0, capacity: 5, distribution: 'even', assignMethod: 'entry_order' },
        createRng(1),
      ),
    ).toThrow(DomainError);
  });
});
