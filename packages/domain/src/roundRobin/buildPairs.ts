import { assert, DomainError } from '../errors';
import { at } from '../internal/at';
import type { Rng } from '../rng';
import { shuffle } from '../rng';
import type { Pair, RoundRobinPlan } from '../types';

/**
 * 設計書 6.1 のプレビュー用。n と k から試合数・×の数・不揃いの有無を出す。
 * k が n−1 を超える指定は n−1 に丸め、丸めたことを clamped で返す。
 */
export function roundRobinPlan(n: number, requestedK: number): RoundRobinPlan {
  assert(Number.isInteger(n) && n >= 0, 'invalid_argument', { field: 'n', value: n });
  assert(Number.isInteger(requestedK) && requestedK >= 1, 'invalid_argument', {
    field: 'k',
    value: requestedK,
  });

  const maxK = Math.max(n - 1, 0);
  const k = Math.min(requestedK, maxK);
  return {
    n,
    requestedK,
    k,
    clamped: k !== requestedK,
    totalMatches: Math.floor((n * k) / 2),
    crossesPerRow: Math.max(n - 1 - k, 0),
    unevenTeamCount: (n * k) % 2 === 1 ? 1 : 0,
  };
}

export interface BuildPairsOptions {
  /**
   * 既定 true。席番号をランダムに入れ替えて×の位置を毎回変える（設計書 6.3）。
   * false にするとシャッフルせず、当たらない相手を円の規則で固定する（決まったルール）。
   */
  readonly shuffleSeats?: boolean;
  /**
   * 'none'（既定）は requestedK に従う。'mirror' は「裏（反対の端）とだけ当たらない」。
   * 席を昇順に並べると当たらないペアが反対角線になり、自分自身の対角線と合わせて×（バッテン）になる。
   */
  readonly exclude?: 'none' | 'mirror';
}

/**
 * 対戦カードを作る（設計書 6.3 巡回グラフ方式）。
 *
 * チームを円周上に並べ、距離 1..⌊k/2⌋ の相手と対戦させる。k が奇数なら、
 * 偶数人数は真向かい、奇数人数は距離 (n−1)/2 の閉路から1本おきに辺を足す
 * （この場合だけ1チームが k−1 試合になる。設計書 6.2）。
 * 最後に席番号をランダムに入れ替えるので、×の位置は毎回変わる。
 *
 * @returns 席番号（0..n−1）のペア。[小さい席, 大きい席] に正規化して昇順で返す
 */
export function buildPairs(
  n: number,
  requestedK: number,
  rng: Rng,
  options: BuildPairsOptions = {},
): Pair[] {
  if (options.exclude === 'mirror') return buildMirrorPairs(n, rng, options.shuffleSeats !== false);

  const { k } = roundRobinPlan(n, requestedK);
  if (n < 2 || k === 0) return [];

  const edges = new Set<string>();
  const addEdge = (a: number, b: number): void => {
    if (a === b) return;
    edges.add(a < b ? `${a},${b}` : `${b},${a}`);
  };

  if (k >= n - 1) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) addEdge(i, j);
    }
  } else {
    const half = Math.floor(k / 2);
    for (let i = 0; i < n; i++) {
      for (let d = 1; d <= half; d++) addEdge(i, (i + d) % n);
    }
    if (k % 2 === 1) {
      if (n % 2 === 0) {
        // 偶数人数: 真向かいの相手を1人追加
        for (let i = 0; i < n / 2; i++) addEdge(i, i + n / 2);
      } else {
        // 奇数人数×奇数試合: 距離 m の閉路から1本おきに m 本だけ追加
        const m = (n - 1) / 2;
        let v = 0;
        for (let c = 0; c < m; c++) {
          addEdge(v, (v + m) % n);
          v = (v + 2 * m) % n;
        }
      }
    }
  }

  const identity = Array.from({ length: n }, (_, i) => i);
  const seat = options.shuffleSeats === false ? identity : shuffle(identity, rng);
  const pairs: Pair[] = [];
  for (const key of edges) {
    const [rawA = '0', rawB = '0'] = key.split(',');
    const a = at(seat, Number(rawA));
    const b = at(seat, Number(rawB));
    pairs.push(a < b ? [a, b] : [b, a]);
  }
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);

  validatePairs(n, k, pairs);
  return pairs;
}

/**
 * 裏（反対の端）とだけ当たらないペア（設計書 6.2b）。
 * i と n-1-i を当てない＝反対角線。偶数人数は全員が1人ずつ当たらず、奇数人数は真ん中が全員と当たる。
 */
function buildMirrorPairs(n: number, rng: Rng, doShuffle: boolean): Pair[] {
  if (n < 2) return [];
  const identity = Array.from({ length: n }, (_, i) => i);
  const seat = doShuffle ? shuffle(identity, rng) : identity;
  const pairs: Pair[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (i + j === n - 1) continue; // 裏どうしは当てない
      const a = at(seat, i);
      const b = at(seat, j);
      pairs.push(a < b ? [a, b] : [b, a]);
    }
  }
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  return pairs;
}

/** 設計書 6.3「生成後に必ず検証する」 */
function validatePairs(n: number, k: number, pairs: readonly Pair[]): void {
  const seen = new Set<string>();
  const degrees = new Array<number>(n).fill(0);

  for (const [a, b] of pairs) {
    if (a === b) throw new DomainError('pair_validation_failed', { reason: 'self_pair', a });
    const key = `${a},${b}`;
    if (seen.has(key)) {
      throw new DomainError('pair_validation_failed', { reason: 'duplicate_pair', a, b });
    }
    seen.add(key);
    degrees[a] = at(degrees, a) + 1;
    degrees[b] = at(degrees, b) + 1;
  }

  const expectedUneven = (n * k) % 2 === 1 ? 1 : 0;
  const uneven = degrees.filter((d) => d === k - 1).length;
  const exact = degrees.filter((d) => d === k).length;
  if (exact !== n - expectedUneven || uneven !== expectedUneven) {
    throw new DomainError('pair_validation_failed', { reason: 'degree_mismatch', n, k, degrees });
  }
}
