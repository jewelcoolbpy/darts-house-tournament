import { describe, expect, it } from 'vitest';

import type { MatchFormat } from '../types';
import { validateScore } from './validateScore';

const firstTo2: MatchFormat = { type: 'first_to', legs: 2 };
const fixed4NoDraw: MatchFormat = { type: 'fixed', legs: 4, allowDraw: false };
const fixed4Draw: MatchFormat = { type: 'fixed', legs: 4, allowDraw: true };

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

  describe('固定4LEG', () => {
    it('2-2 は allowDraw=false なら不可', () => {
      const result = validateScore(fixed4NoDraw, 2, 2);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('draw_not_allowed');
    });

    it('2-2 は allowDraw=true なら可', () => {
      expect(validateScore(fixed4Draw, 2, 2).ok).toBe(true);
    });

    it('3-1 は可（合計が固定LEG数）', () => {
      expect(validateScore(fixed4NoDraw, 3, 1).ok).toBe(true);
    });

    it('3-0 は不可（合計が固定LEG数と違う）', () => {
      const result = validateScore(fixed4NoDraw, 3, 0);
      expect(result.ok).toBe(false);
      expect(result.ok === false && result.code).toBe('total_mismatch');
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
