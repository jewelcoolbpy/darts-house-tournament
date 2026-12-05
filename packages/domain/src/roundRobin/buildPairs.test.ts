import { describe, expect, it } from 'vitest';

import { createRng } from '../rng';
import type { Pair } from '../types';
import { buildPairs, roundRobinPlan } from './buildPairs';

/** 各席の試合数を数える */
function degrees(n: number, pairs: readonly Pair[]): number[] {
  const counts = new Array<number>(n).fill(0);
  for (const [a, b] of pairs) {
    counts[a] = (counts[a] ?? 0) + 1;
    counts[b] = (counts[b] ?? 0) + 1;
  }
  return counts;
}

function hasDuplicateOrSelfPair(pairs: readonly Pair[]): boolean {
  const seen = new Set<string>();
  for (const [a, b] of pairs) {
    if (a === b) return true;
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

describe('buildPairs（設計書 6.3）', () => {
  it('n=7, k=4 → 14試合・全チーム4試合・各チームの×は2', () => {
    const pairs = buildPairs(7, 4, createRng(1));
    expect(pairs).toHaveLength(14);
    expect(degrees(7, pairs)).toEqual([4, 4, 4, 4, 4, 4, 4]);
    // ×の数 = n - 1 - k
    expect(roundRobinPlan(7, 4).crossesPerRow).toBe(2);
  });

  it('n=6, k=5 → フルロビン15試合・×なし', () => {
    const pairs = buildPairs(6, 5, createRng(1));
    expect(pairs).toHaveLength(15);
    expect(degrees(6, pairs)).toEqual([5, 5, 5, 5, 5, 5]);
    expect(roundRobinPlan(6, 5).crossesPerRow).toBe(0);
  });

  it('n=6, k=3 → 9試合・全チーム3試合', () => {
    const pairs = buildPairs(6, 3, createRng(1));
    expect(pairs).toHaveLength(9);
    expect(degrees(6, pairs)).toEqual([3, 3, 3, 3, 3, 3]);
  });

  it('n=7, k=3 → 10試合・6チームが3試合、1チームが2試合（6.2）', () => {
    const pairs = buildPairs(7, 3, createRng(1));
    expect(pairs).toHaveLength(10);
    const counts = degrees(7, pairs).sort((a, b) => a - b);
    expect(counts).toEqual([2, 3, 3, 3, 3, 3, 3]);
  });

  it('n=3〜12 × k=1〜n−1 の全組み合わせで、重複なし・自己対戦なし・試合数条件を満たす', () => {
    for (let n = 3; n <= 12; n++) {
      for (let k = 1; k <= n - 1; k++) {
        const pairs = buildPairs(n, k, createRng(n * 100 + k));
        const label = `n=${n}, k=${k}`;

        expect(hasDuplicateOrSelfPair(pairs), label).toBe(false);
        expect(pairs.length, label).toBe(Math.floor((n * k) / 2));

        const counts = degrees(n, pairs);
        const low = counts.filter((c) => c === k - 1).length;
        const exact = counts.filter((c) => c === k).length;
        if ((n * k) % 2 === 0) {
          expect(exact, label).toBe(n);
        } else {
          // 奇数×奇数は1チームだけ k-1 試合（6.2）
          expect(low, label).toBe(1);
          expect(exact, label).toBe(n - 1);
        }

        for (const [a, b] of pairs) {
          expect(a >= 0 && a < n && b >= 0 && b < n, label).toBe(true);
        }
      }
    }
  });

  it('同じシードなら同じ結果を返す（再現性）', () => {
    const first = buildPairs(9, 4, createRng(2026));
    const second = buildPairs(9, 4, createRng(2026));
    expect(first).toEqual(second);
  });

  it('違うシードなら×の位置が変わる', () => {
    const first = buildPairs(9, 4, createRng(1));
    const second = buildPairs(9, 4, createRng(2));
    expect(first).not.toEqual(second);
  });

  it('k が n−1 を超えたら n−1 に丸める（6.1）', () => {
    const plan = roundRobinPlan(5, 9);
    expect(plan.k).toBe(4);
    expect(plan.clamped).toBe(true);
    expect(buildPairs(5, 9, createRng(1))).toHaveLength(10);
  });

  it('n < 2 なら試合は作られない', () => {
    expect(buildPairs(1, 1, createRng(1))).toEqual([]);
    expect(buildPairs(0, 1, createRng(1))).toEqual([]);
  });

  it('k < 1 は例外', () => {
    expect(() => buildPairs(6, 0, createRng(1))).toThrow();
  });
});

describe('buildPairs：shuffleSeats=false（当たらない相手を円の規則で固定）', () => {
  it('席をシャッフルしないと、どの rng でも同じ組み合わせになる（決定的）', () => {
    const a = buildPairs(6, 3, createRng(1), { shuffleSeats: false });
    const b = buildPairs(6, 3, createRng(999), { shuffleSeats: false });
    expect(a).toEqual(b);
  });

  it('6チーム・3試合：席0は距離1と真向かい（1・5・3）と当たり、2・4とは当たらない', () => {
    const pairs = buildPairs(6, 3, createRng(1), { shuffleSeats: false });
    const opp = (seat: number) =>
      pairs.filter(([x, y]) => x === seat || y === seat).map(([x, y]) => (x === seat ? y : x)).sort((m, n) => m - n);
    expect(opp(0)).toEqual([1, 3, 5]);
  });

  it('各席の試合数は k（決定的でも次数は保たれる）', () => {
    const pairs = buildPairs(6, 3, createRng(1), { shuffleSeats: false });
    expect(degrees(6, pairs)).toEqual([3, 3, 3, 3, 3, 3]);
  });
});

describe('buildPairs：exclude=mirror（裏とだけ当たらない＝バッテン）', () => {
  const opp = (pairs: readonly Pair[], seat: number) =>
    pairs
      .filter(([x, y]) => x === seat || y === seat)
      .map(([x, y]) => (x === seat ? y : x))
      .sort((m, n) => m - n);

  it('6チーム：各席は裏（n-1-i）とだけ当たらない（1-6 / 2-5 / 3-4）', () => {
    const pairs = buildPairs(6, 5, createRng(1), { shuffleSeats: false, exclude: 'mirror' });
    expect(opp(pairs, 0)).toEqual([1, 2, 3, 4]); // 席0は席5(裏)と当たらない
    expect(opp(pairs, 1)).toEqual([0, 2, 3, 5]); // 席1は席4(裏)と当たらない
    expect(opp(pairs, 2)).toEqual([0, 1, 4, 5]); // 席2は席3(裏)と当たらない
  });

  it('6チーム：当たらないのは反対角線の3ペアだけ（self除く）', () => {
    const pairs = buildPairs(6, 5, createRng(1), { shuffleSeats: false, exclude: 'mirror' });
    // フル15 − 裏3 = 12試合
    expect(pairs).toHaveLength(12);
  });

  it('奇数7チーム：真ん中の席は全員と当たる（裏が自分自身）', () => {
    const pairs = buildPairs(7, 6, createRng(1), { shuffleSeats: false, exclude: 'mirror' });
    expect(opp(pairs, 3)).toEqual([0, 1, 2, 4, 5, 6]); // 席3は全員と当たる
    expect(opp(pairs, 0)).toEqual([1, 2, 3, 4, 5]); // 席0は席6(裏)と当たらない
  });
});

describe('roundRobinPlan（設計書 6.1 のプレビュー）', () => {
  it('7チーム・4試合 → 総試合数14・×2・不足チームなし', () => {
    expect(roundRobinPlan(7, 4)).toEqual({
      n: 7,
      requestedK: 4,
      k: 4,
      clamped: false,
      totalMatches: 14,
      crossesPerRow: 2,
      unevenTeamCount: 0,
    });
  });

  it('7チーム・3試合 → 1チームだけ試合数が1少ない（6.2）', () => {
    const plan = roundRobinPlan(7, 3);
    expect(plan.totalMatches).toBe(10);
    expect(plan.unevenTeamCount).toBe(1);
  });
});
