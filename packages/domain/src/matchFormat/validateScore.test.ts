import { describe, expect, it } from 'vitest';

import type { MatchFormat } from '../types';
import { validateScore } from './validateScore';

const firstTo2: MatchFormat = { type: 'first_to', legs: 2 };
const fixed3: MatchFormat = { type: 'fixed', legs: 3 }; // 固定は必ず奇数（引き分けなし）

describe('validateScore（設計書 10.5 / F-503）', () => {
  describe('2LEG先取', () => {
    it('2-1 は可', () => {
      expect(validateScore(firstTo2, 2, 1).ok).toBe(true);
    });

    it('2-2 は不可（両者が先取数に到達）', () => {
      const result = validateScore(firstTo2, 2, 2);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('both_reached_target');
    });

    it('3-0 は不可（先取数を超えている）', () => {
      const result = validateScore(firstTo2, 3, 0);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('over_target');
    });

    it('1-0 は不可（どちらも先取数に未到達）', () => {
      const result = validateScore(firstTo2, 1, 0);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('no_winner');
    });

    it('2-0 は可', () => {
      expect(validateScore(firstTo2, 2, 0).ok).toBe(true);
    });
  });

  describe('固定3LEG（引き分けは存在しない）', () => {
    it('2-1 は可（合計が固定LEG数）', () => {
      expect(validateScore(fixed3, 2, 1).ok).toBe(true);
    });

    it('3-0 は可（合計3のストレート勝ち）', () => {
      expect(validateScore(fixed3, 3, 0).ok).toBe(true);
    });

    it('3-1 は不可（合計が固定LEG数と違う）', () => {
      const result = validateScore(fixed3, 3, 1);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('total_mismatch');
    });

    it('1-1 は不可（合計が固定LEG数と違う）', () => {
      const result = validateScore(fixed3, 1, 1);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('total_mismatch');
    });

    it('引き分けのスコアは常に不可（偶数固定でも）', () => {
      // 型上は固定は奇数だが、万一の偶数固定でも引き分けは不可
      const even: MatchFormat = { type: 'fixed', legs: 4 };
      const result = validateScore(even, 2, 2);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('draw_not_allowed');
    });
  });

  describe('入力値そのものが不正', () => {
    it('負数は不可', () => {
      const result = validateScore(firstTo2, 2, -1);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('negative');
    });

    it('整数でない値は不可', () => {
      const result = validateScore(firstTo2, 1.5, 0);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('not_integer');
    });
  });
});
