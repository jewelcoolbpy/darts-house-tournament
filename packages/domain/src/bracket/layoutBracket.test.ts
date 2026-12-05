import { describe, expect, it } from 'vitest';
import { buildBracket } from './buildBracket';
import { layoutBracket } from './layoutBracket';
import type {
  BracketLayoutMatch,
  BracketLayoutOptions,
  BracketMatch,
  BracketSeeding,
  TeamId,
} from '../types';

const OPTS: BracketLayoutOptions = {
  orientation: 'horizontal',
  boxW: 148,
  boxH: 56,
  colGap: 28,
  rowGap: 12,
};

/** N チームの枠。byes 個だけ BYE（空き枠）を各1回戦に1つずつ散らす。 */
function seedingOf(size: number, byes = 0): BracketSeeding {
  const slots: (TeamId | null)[] = [];
  for (let i = 0; i < size; i++) slots.push(`t${i}`);
  // 1回戦の teamB（奇数 index）を先頭から byes 個だけ空きにする
  for (let b = 0; b < byes; b++) slots[b * 2 + 1] = null;
  return { size, slots, seeds: [], byeTeamIds: [] };
}

function toLayoutInput(matches: readonly BracketMatch[]): BracketLayoutMatch[] {
  return matches.map((m) => ({
    key: m.key,
    roundNo: m.roundNo,
    posInRound: m.posInRound,
    nextMatchKey: m.nextMatchKey,
    nextSlot: m.nextSlot,
    isThirdPlace: m.isThirdPlace,
    decided: m.winnerTeamId !== null,
  }));
}

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function assertNoOverlap(boxes: readonly { key: string; x: number; y: number; w: number; h: number }[]) {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(
        overlaps(boxes[i]!, boxes[j]!),
        `${boxes[i]!.key} overlaps ${boxes[j]!.key}`,
      ).toBe(false);
    }
  }
}

describe('layoutBracket（横型）', () => {
  for (const size of [4, 8, 16, 32]) {
    describe(`${size} チーム`, () => {
      const matches = buildBracket(seedingOf(size), { thirdPlace: true });
      const input = toLayoutInput(matches);
      const layout = layoutBracket(input, OPTS);
      const mainCount = input.filter((m) => !m.isThirdPlace).length;

      it('3位決定戦を除いた全試合ぶんの枠がある', () => {
        expect(layout.boxes).toHaveLength(mainCount);
        expect(layout.boxes.some((b) => b.key === 'third')).toBe(false);
      });

      it('枠が重ならない（優勝枠も含む）', () => {
        const all = [...layout.boxes, ...(layout.champion ? [layout.champion] : [])];
        assertNoOverlap(all);
      });

      it('優勝枠が決勝の右にある', () => {
        const finalBox = layout.boxes.find((b) => b.roundNo === Math.log2(size));
        expect(layout.champion).not.toBeNull();
        expect(finalBox).toBeTruthy();
        expect(layout.champion!.x).toBeGreaterThan(finalBox!.x);
      });

      it('各試合の線が、次の試合の枠の該当スロットの行に入る', () => {
        const byKey = new Map(layout.boxes.map((b) => [b.key, b]));
        for (const m of input) {
          if (m.isThirdPlace || m.nextMatchKey === null) continue;
          const line = layout.lines.find((l) => l.fromKey === m.key && l.toKey === m.nextMatchKey);
          expect(line, `line ${m.key}->${m.nextMatchKey}`).toBeTruthy();
          const from = byKey.get(m.key)!;
          const to = byKey.get(m.nextMatchKey)!;
          const first = line!.points[0]!;
          const last = line!.points[line!.points.length - 1]!;
          // 出発は自分の右中央
          expect(first.x).toBeCloseTo(from.x + from.w, 5);
          expect(first.y).toBeCloseTo(from.y + from.h / 2, 5);
          // 到着は次枠の左端・該当スロットの行
          expect(last.x).toBeCloseTo(to.x, 5);
          const slotY = to.y + (m.nextSlot === 'a' ? to.h * 0.25 : to.h * 0.75);
          expect(last.y).toBeCloseTo(slotY, 5);
        }
      });

      it('勝ち上がり線の総数は N-1（優勝への線を含む）', () => {
        expect(layout.lines).toHaveLength(size - 1);
      });
    });
  }

  it('決着済みの数だけアクセント線になる', () => {
    const matches = buildBracket(seedingOf(8), { thirdPlace: true });
    const input = toLayoutInput(matches).map((m) => ({ ...m, decided: true }));
    const layout = layoutBracket(input, OPTS);
    // 全試合決着 → 全線アクセント（優勝への線含む）
    expect(layout.lines.every((l) => l.accent)).toBe(true);
    const none = layoutBracket(
      input.map((m) => ({ ...m, decided: false })),
      OPTS,
    );
    expect(none.lines.some((l) => l.accent)).toBe(false);
  });

  it('BYE があっても枠が重ならず線がつながる（16チーム・2 BYE）', () => {
    const matches = buildBracket(seedingOf(16, 2), { thirdPlace: true });
    const input = toLayoutInput(matches);
    const layout = layoutBracket(input, OPTS);
    const all = [...layout.boxes, ...(layout.champion ? [layout.champion] : [])];
    assertNoOverlap(all);
    const keys = new Set(layout.boxes.map((b) => b.key));
    for (const l of layout.lines) {
      if (l.toKey === '__champion__') continue;
      expect(keys.has(l.toKey)).toBe(true);
    }
  });
});

describe('layoutBracket（左右対称）', () => {
  const SYM: BracketLayoutOptions = { ...OPTS, orientation: 'symmetric' };

  for (const size of [4, 8, 16, 32]) {
    it(`${size} チーム：枠が重ならず、決勝が中央にある`, () => {
      const matches = buildBracket(seedingOf(size), { thirdPlace: true });
      const layout = layoutBracket(toLayoutInput(matches), SYM);
      const all = [...layout.boxes, ...(layout.champion ? [layout.champion] : [])];
      assertNoOverlap(all);
      const finalBox = layout.boxes.find((b) => b.roundNo === Math.log2(size))!;
      const finalCenter = finalBox.x + finalBox.w / 2;
      // 決勝は全体の中央付近
      expect(Math.abs(finalCenter - layout.width / 2)).toBeLessThanOrEqual(finalBox.w);
      // 左右両側に枠がある
      expect(layout.boxes.some((b) => b.side === 'left')).toBe(true);
      expect(layout.boxes.some((b) => b.side === 'right')).toBe(true);
      expect(finalBox.side).toBe('center');
    });
  }
});
