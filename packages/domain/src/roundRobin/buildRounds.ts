import { at } from '../internal/at';
import type { Pair } from '../types';

export interface BuildRoundsOptions {
  /**
   * ラウンド内の試合順を並べ替えて、前ラウンド最後の試合と次ラウンド最初の試合に
   * 同じチームが出る回数を減らす（設計書 9.1）。既定で有効。
   */
  readonly minimizeBackToBack?: boolean;
}

/**
 * 対戦カードをラウンドに分ける（設計書 9.1）。
 *
 * - フルロビンはサークル方式（ベルガー表）。奇数人数は毎ラウンド1チームが休み
 * - 部分ロビンは貪欲法。「残り試合数が多いチームを含むペア」を優先して消化ペースを揃える
 *
 * ラウンド編成後、ラウンド内の試合順を並べ替えて連戦を減らす。
 * これは決定的なヒューリスティックで、連戦回数が最小であることは保証しない。
 */
export function buildRounds(
  n: number,
  pairs: readonly Pair[],
  options: BuildRoundsOptions = {},
): Pair[][] {
  if (pairs.length === 0) return [];

  const isFullRobin = n >= 2 && pairs.length === (n * (n - 1)) / 2;
  const rounds = isFullRobin ? circleMethod(n) : greedyRounds(n, pairs);

  return options.minimizeBackToBack === false ? rounds : reduceBackToBack(rounds);
}

/** 連戦回数：前ラウンド最後の試合と次ラウンド最初の試合に出る同一チームの数 */
export function countBackToBack(rounds: readonly Pair[][]): number {
  let count = 0;
  for (let r = 1; r < rounds.length; r++) {
    const prev = at(rounds, r - 1);
    const current = at(rounds, r);
    const lastTeams = new Set<number>(at(prev, prev.length - 1));
    for (const team of at(current, 0)) {
      if (lastTeams.has(team)) count++;
    }
  }
  return count;
}

/** サークル方式。奇数人数はダミー（休み）を1つ足して回す */
function circleMethod(n: number): Pair[][] {
  const size = n % 2 === 0 ? n : n + 1;
  const BYE = -1;
  const ring: number[] = Array.from({ length: n }, (_, i) => i);
  if (size > n) ring.push(BYE);

  const rounds: Pair[][] = [];
  for (let r = 0; r < size - 1; r++) {
    const round: Pair[] = [];
    for (let i = 0; i < size / 2; i++) {
      const a = at(ring, i);
      const b = at(ring, size - 1 - i);
      if (a === BYE || b === BYE) continue;
      round.push(a < b ? [a, b] : [b, a]);
    }
    rounds.push(round);

    // 先頭を固定して残りを回す
    ring.splice(1, 0, at(ring, ring.length - 1));
    ring.pop();
  }
  return rounds;
}

/** 貪欲法。残り試合数が多いチームを含むペアを先に入れる */
function greedyRounds(n: number, pairs: readonly Pair[]): Pair[][] {
  const remaining = new Array<number>(Math.max(n, 0)).fill(0);
  for (const [a, b] of pairs) {
    remaining[a] = at(remaining, a) + 1;
    remaining[b] = at(remaining, b) + 1;
  }

  const unplaced = pairs.map((pair, index) => ({ pair, index }));
  const rounds: Pair[][] = [];

  while (unplaced.length > 0) {
    const used = new Set<number>();
    const round: Pair[] = [];

    for (;;) {
      let bestIndex = -1;
      let bestScore: readonly [number, number, number, number] | null = null;

      for (let i = 0; i < unplaced.length; i++) {
        const entry = at(unplaced, i);
        const [a, b] = entry.pair;
        if (used.has(a) || used.has(b)) continue;

        const ra = at(remaining, a);
        const rb = at(remaining, b);
        const score = [
          Math.max(ra, rb),
          ra + rb,
          -a, // 席番号が小さいほうを優先（決定的にするため）
          -b,
        ] as const;
        if (bestScore === null || isBetter(score, bestScore)) {
          bestScore = score;
          bestIndex = i;
        }
      }

      if (bestIndex < 0) break;
      const chosen = at(unplaced.splice(bestIndex, 1), 0);
      const [a, b] = chosen.pair;
      used.add(a);
      used.add(b);
      remaining[a] = at(remaining, a) - 1;
      remaining[b] = at(remaining, b) - 1;
      round.push(chosen.pair);
    }

    if (round.length === 0) break; // 置けるペアが無い（理論上起きない）
    rounds.push(round);
  }

  return rounds;
}

function isBetter(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): boolean {
  for (let i = 0; i < a.length; i++) {
    const x = at(a, i);
    const y = at(b, i);
    if (x !== y) return x > y;
  }
  return false;
}

/**
 * 各ラウンドの先頭に、前ラウンド最後の試合と重複しない試合を持ってくる。
 * 入力を書き換えず、ラウンドの集合は変えない（どの試合がどのラウンドかは不変）。
 */
function reduceBackToBack(rounds: readonly Pair[][]): Pair[][] {
  const result = rounds.map((round) => [...round]);

  for (let r = 1; r < result.length; r++) {
    const prev = at(result, r - 1);
    const current = at(result, r);
    if (current.length < 2) continue;
    const lastTeams = new Set<number>(at(prev, prev.length - 1));

    const head = at(current, 0);
    if (!head.some((team) => lastTeams.has(team))) continue;

    const swapIndex = current.findIndex((pair) => !pair.some((team) => lastTeams.has(team)));
    if (swapIndex > 0) {
      current[0] = at(current, swapIndex);
      current[swapIndex] = head;
    }
  }

  return result;
}
