import type { MatchFormat, ValidationResult } from '../types';

const OK: ValidationResult = { ok: true };

/**
 * スコアの妥当性を判定する（設計書 10.5 / F-503）。
 *
 * - 先取形式：勝者がちょうど先取数、敗者は先取数未満
 * - 固定形式：合計が固定LEG数。引き分けは allowDraw のときだけ可
 */
export function validateScore(
  format: MatchFormat,
  legsA: number,
  legsB: number,
): ValidationResult {
  if (!Number.isInteger(legsA) || !Number.isInteger(legsB)) {
    return { ok: false, code: 'not_integer' };
  }
  if (legsA < 0 || legsB < 0) {
    return { ok: false, code: 'negative' };
  }

  if (format.type === 'first_to') {
    const target = format.legs;
    if (legsA > target || legsB > target) {
      return { ok: false, code: 'over_target' };
    }
    if (legsA === target && legsB === target) {
      return { ok: false, code: 'both_reached_target' };
    }
    if (legsA !== target && legsB !== target) {
      return { ok: false, code: 'no_winner' };
    }
    return OK;
  }

  // 固定形式：合計が固定LEG数（固定LEGは必ず奇数なので勝敗が必ず付く）。引き分けは存在しない
  if (legsA + legsB !== format.legs) {
    return { ok: false, code: 'total_mismatch' };
  }
  if (legsA === legsB) {
    return { ok: false, code: 'draw_not_allowed' };
  }
  return OK;
}
