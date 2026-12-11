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
  pillW: 168,
  pillH: 30,
  colGap: 36,
  inGap: 6,
  outGap: 14,
};

function seedingOf(size: number, byes = 0): BracketSeeding {
  const slots: (TeamId | null)[] = [];
  for (let i = 0; i < size; i++) slots.push(`t${i}`);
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
    winnerSlot: m.winnerTeamId === null ? null : m.winnerTeamId === m.teamA ? 'a' : 'b',
  }));
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function assertNoOverlap(boxes: readonly { x: number; y: number; w: number; h: number }[], label: (i: number) => string) {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(overlaps(boxes[i]!, boxes[j]!), `${label(i)} overlaps ${label(j)}`).toBe(false);
    }
  }
}

describe('layoutBracket（横型・ピル方式）', () => {
  for (const size of [4, 8, 16, 32]) {
    describe(`${size} チーム`, () => {
      const matches = buildBracket(seedingOf(size), { thirdPlace: true });
      const input = toLayoutInput(matches);
      const layout = layoutBracket(input, OPTS);
      const mainCount = input.filter((m) => !m.isThirdPlace).length;

      it('1試合につき2ピル（3位決定戦は除外）', () => {
        expect(layout.pills).toHaveLength(mainCount * 2);
        expect(layout.pills.some((p) => p.matchKey === 'third')).toBe(false);
      });

      it('ピルが重ならない（優勝枠も含む）', () => {
        const all = [...layout.pills, ...(layout.champion ? [layout.champion] : [])];
        assertNoOverlap(all, (i) => (all[i] as { matchKey?: string }).matchKey ?? 'champion');
      });

      it('優勝枠が決勝の右にある', () => {
        const finalPill = layout.pills.find((p) => p.roundNo === Math.log2(size));
        expect(layout.champion).not.toBeNull();
        expect(finalPill).toBeTruthy();
        expect(layout.champion!.x).toBeGreaterThan(finalPill!.x);
      });

      it('各試合に1本のコネクタがあり、onward が親ピルに届く', () => {
        const R = Math.log2(size);
        const pillCenter = (key: string, slot: 'a' | 'b') => {
          const p = layout.pills.find((x) => x.matchKey === key && x.slot === slot)!;
          return { x: p.x, y: p.y + p.h / 2, right: p.x + p.w };
        };
        for (const m of input) {
          if (m.isThirdPlace) continue;
          const c = layout.connectors.find((x) => x.matchKey === m.key)!;
          expect(c, `connector ${m.key}`).toBeTruthy();
          if (m.roundNo === R) {
            // 横型：決勝も通常のブラケットで優勝枠へ向かう
            const onward = c.segments.find((s) => s.kind === 'onward')!;
            const last = onward.points[onward.points.length - 1]!;
            expect(last.x).toBeCloseTo(layout.champion!.x, 5);
            expect(last.y).toBeCloseTo(layout.champion!.y + layout.champion!.h / 2, 5);
          } else {
            const onward = c.segments.find((s) => s.kind === 'onward')!;
            const last = onward.points[onward.points.length - 1]!;
            const parent = pillCenter(m.nextMatchKey!, m.nextSlot!);
            expect(last.x).toBeCloseTo(parent.x, 5); // 横型は親の左端へ
            expect(last.y).toBeCloseTo(parent.y, 5);
          }
        }
      });

      it('決着済みコネクタに winnerSlot が入る（赤線にする根拠）', () => {
        const decided = input.filter((m) => !m.isThirdPlace && m.decided);
        for (const m of decided) {
          const c = layout.connectors.find((x) => x.matchKey === m.key)!;
          expect(c.decided).toBe(true);
          expect(c.winnerSlot === 'a' || c.winnerSlot === 'b').toBe(true);
        }
      });
    });
  }

  it('BYE があってもピルが重ならずコネクタが成立（16チーム・2 BYE）', () => {
    const matches = buildBracket(seedingOf(16, 2), { thirdPlace: true });
    const layout = layoutBracket(toLayoutInput(matches), OPTS);
    const all = [...layout.pills, ...(layout.champion ? [layout.champion] : [])];
    assertNoOverlap(all, (i) => String(i));
    expect(layout.connectors.length).toBe(matches.filter((m) => !m.isThirdPlace).length);
  });
});

describe('layoutBracket（左右対称・ピル方式）', () => {
  const SYM: BracketLayoutOptions = { ...OPTS, orientation: 'symmetric' };

  for (const size of [4, 8, 16, 32]) {
    it(`${size} チーム：ピルが重ならず、決勝の2ピルが左右に分かれ、優勝が中央`, () => {
      const matches = buildBracket(seedingOf(size), { thirdPlace: true });
      const layout = layoutBracket(toLayoutInput(matches), SYM);
      const all = [...layout.pills, ...(layout.champion ? [layout.champion] : [])];
      assertNoOverlap(all, (i) => String(i));

      const R = Math.log2(size);
      const finalPills = layout.pills.filter((p) => p.roundNo === R);
      expect(finalPills).toHaveLength(2);
      expect(finalPills.map((p) => p.side).sort()).toEqual(['left', 'right']);

      // 優勝は左右 finalist の間
      const champCenter = layout.champion!.x + layout.champion!.w / 2;
      const lx = finalPills.find((p) => p.side === 'left')!.x;
      const rx = finalPills.find((p) => p.side === 'right')!.x;
      expect(champCenter).toBeGreaterThan(lx);
      expect(champCenter).toBeLessThan(rx + layout.champion!.w);

      expect(layout.pills.some((p) => p.side === 'left')).toBe(true);
      expect(layout.pills.some((p) => p.side === 'right')).toBe(true);
    });
  }
});

describe('layoutBracket（横型・advColW で2回戦以降を細くする＝スマホ1画面）', () => {
  const ADV = 16;
  for (const size of [8, 16]) {
    it(`${size}チーム：1回戦だけ pillW、2回戦以降は advColW、全体幅が uniform より狭い`, () => {
      const matches = buildBracket(seedingOf(size), { thirdPlace: true });
      const input = toLayoutInput(matches);
      const uniform = layoutBracket(input, OPTS);
      const compact = layoutBracket(input, { ...OPTS, advColW: ADV });

      const r1 = compact.pills.filter((p) => p.roundNo === 1);
      const adv = compact.pills.filter((p) => p.roundNo > 1);
      expect(r1.length).toBeGreaterThan(0);
      expect(adv.length).toBeGreaterThan(0);
      expect(r1.every((p) => p.w === OPTS.pillW)).toBe(true);
      expect(adv.every((p) => p.w === ADV)).toBe(true);

      // 1画面に収めるため、全体幅は従来（uniform）より確実に狭い
      expect(compact.width).toBeLessThan(uniform.width);
      // 高さ（縦の伸び）は維持
      expect(compact.height).toBe(uniform.height);
      // 枠どうしは重ならない（表示用座標として破綻しない）
      const boxes = [...compact.pills, ...(compact.champion ? [compact.champion] : [])];
      assertNoOverlap(boxes, (i) => String(i));
    });
  }
});
