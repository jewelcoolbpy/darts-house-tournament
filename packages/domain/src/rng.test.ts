import { describe, expect, it } from 'vitest';

import { createRng, shuffle } from './rng';

describe('createRng（設計書 11.2：乱数は引数で渡す）', () => {
  it('同じシードなら同じ列を返す', () => {
    const a = createRng(12345);
    const b = createRng(12345);
    const seqA = [a(), a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b(), b()];
    expect(seqA).toEqual(seqB);
  });

  it('違うシードなら違う列を返す', () => {
    const a = createRng(1);
    const b = createRng(2);
    expect([a(), a(), a()]).not.toEqual([b(), b(), b()]);
  });

  it('0以上1未満を返す', () => {
    const rng = createRng(7);
    for (let i = 0; i < 200; i++) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('shuffle', () => {
  it('元の配列を書き換えず、同じ要素を保持する', () => {
    const source = [0, 1, 2, 3, 4, 5, 6];
    const shuffled = shuffle(source, createRng(99));
    expect(source).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([...shuffled].sort((x, y) => x - y)).toEqual(source);
  });

  it('同じシードなら同じ並びになる', () => {
    const first = shuffle([0, 1, 2, 3, 4, 5, 6], createRng(42));
    const second = shuffle([0, 1, 2, 3, 4, 5, 6], createRng(42));
    expect(first).toEqual(second);
  });
});
