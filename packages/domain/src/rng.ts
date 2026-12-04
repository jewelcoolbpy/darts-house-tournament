import { at } from './internal/at';

/**
 * シード付き乱数（設計書 11.2）。
 *
 * ドメイン層は Math.random を使わない。呼び出し側が Rng を作って渡すことで、
 * 同じシードなら同じ対戦カード・同じ抽選結果を再現できる（groups.pair_seed に保存する）。
 */
export type Rng = () => number;

/** mulberry32。32bit シードから 0 以上 1 未満を返す */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates。元の配列は書き換えない */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = at(result, i);
    result[i] = at(result, j);
    result[j] = a;
  }
  return result;
}
