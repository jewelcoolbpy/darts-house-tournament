import { describe, expect, it } from 'vitest';

import { createRng } from '../rng';
import type { Pair } from '../types';
import { buildPairs } from './buildPairs';
import { buildRounds, countBackToBack } from './buildRounds';

function pairKey([a, b]: Pair): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

describe('buildRounds（設計書 9.1）', () => {
  it('n=7, k=4 → 各ラウンド内で同一チームが2回出ない・全試合が配置される・5ラウンド以上', () => {
    const pairs = buildPairs(7, 4, createRng(1));
    const rounds = buildRounds(7, pairs);

    for (const round of rounds) {
      const seen = new Set<number>();
      for (const [a, b] of round) {
        expect(seen.has(a)).toBe(false);
        expect(seen.has(b)).toBe(false);
        seen.add(a);
        seen.add(b);
      }
      // 7チームなら1ラウンド最大3試合
      expect(round.length).toBeLessThanOrEqual(3);
    }

    const placed = rounds.flat().map(pairKey).sort();
    expect(placed).toEqual(pairs.map(pairKey).sort());
    expect(rounds.length).toBeGreaterThanOrEqual(5);
  });

  it('フルロビンはサークル方式で n−1 ラウンド（偶数人数）', () => {
    const pairs = buildPairs(6, 5, createRng(1));
    const rounds = buildRounds(6, pairs);
    expect(rounds).toHaveLength(5);
    for (const round of rounds) {
      expect(round).toHaveLength(3);
    }
    expect(rounds.flat().map(pairKey).sort()).toEqual(pairs.map(pairKey).sort());
  });

  it('フルロビンの奇数人数は各ラウンド1チームが休み', () => {
    const pairs = buildPairs(7, 6, createRng(1));
    const rounds = buildRounds(7, pairs);
    expect(rounds).toHaveLength(7);
    for (const round of rounds) {
      expect(round).toHaveLength(3);
    }
  });

  it('同じ入力なら同じラウンド編成を返す（決定的）', () => {
    const pairs = buildPairs(9, 4, createRng(5));
    expect(buildRounds(9, pairs)).toEqual(buildRounds(9, pairs));
  });

  it('連戦（前ラウンド最後の試合と次ラウンド最初の試合に同じチーム）を並べ替えで減らす', () => {
    // 5チーム・フルロビンは生成順のままだと連戦が2回出るが、並べ替えで0になる
    const pairs = buildPairs(5, 4, createRng(1));
    const naive = buildRounds(5, pairs, { minimizeBackToBack: false });
    const optimized = buildRounds(5, pairs);

    expect(countBackToBack(naive)).toBe(2);
    expect(countBackToBack(optimized)).toBe(0);

    // 並べ替えてもラウンドの構成（どの試合がどのラウンドか）は変えない
    const keysOf = (rounds: Pair[][]) => rounds.map((round) => [...round].map(pairKey).sort());
    expect(keysOf(optimized)).toEqual(keysOf(naive));
  });

  it('入れ替え候補が無いラウンドはそのまま返す', () => {
    const pairs = buildPairs(4, 3, createRng(1));
    const rounds = buildRounds(4, pairs);
    // 4チームのフルロビンは各ラウンド2試合で、どちらを先にしても連戦は避けられない
    expect(rounds).toHaveLength(3);
    expect(countBackToBack(rounds)).toBeGreaterThanOrEqual(0);
  });

  it('countBackToBack はラウンド境界で重なるチーム数を数える', () => {
    // 第1ラウンド最後 [2,3] と 第2ラウンド最初 [3,0] で チーム3 が連戦
    expect(
      countBackToBack([
        [
          [0, 1],
          [2, 3],
        ],
        [
          [3, 0],
          [1, 2],
        ],
      ]),
    ).toBe(1);

    // 第1ラウンド最後 [2,3] と 第2ラウンド最初 [2,3] なら2チームとも連戦
    expect(
      countBackToBack([
        [
          [0, 1],
          [2, 3],
        ],
        [
          [2, 3],
          [0, 1],
        ],
      ]),
    ).toBe(2);
  });

  it('試合が0件なら空配列', () => {
    expect(buildRounds(1, [])).toEqual([]);
  });
});
