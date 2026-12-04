import { describe, expect, it } from 'vitest';

import { DomainError } from '../errors';
import { createRng } from '../rng';
import type { GroupStanding, StandingRow, TeamId } from '../types';
import { meetingRound, seedBracket, standardBracketOrder } from './seedBracket';

function row(
  teamId: TeamId,
  rank: number,
  stats: { wins: number; played: number; legsWon: number; legsLost: number },
): StandingRow {
  const { wins, played, legsWon, legsLost } = stats;
  return {
    teamId,
    rank,
    played,
    wins,
    losses: played - wins,
    draws: 0,
    legsWon,
    legsLost,
    legDiff: legsWon - legsLost,
    winRate: played === 0 ? 0 : wins / played,
    legRate: legsWon + legsLost === 0 ? 0 : legsWon / (legsWon + legsLost),
    remaining: 0,
    decidedBy: 'wins',
    tied: false,
    rateSubstituted: false,
  };
}

/** 3チームのグループ。1位から順に強い（全グループ同じ成績＝組名順で並ぶ） */
function group(name: string, extra?: Partial<Record<'thirdWins', number>>): GroupStanding {
  return {
    groupId: `g-${name}`,
    name,
    rows: [
      row(`${name}1`, 1, { wins: 3, played: 3, legsWon: 6, legsLost: 1 }),
      row(`${name}2`, 2, { wins: 2, played: 3, legsWon: 5, legsLost: 3 }),
      row(`${name}3`, 3, { wins: extra?.thirdWins ?? 1, played: 3, legsWon: 3, legsLost: 5 }),
    ],
  };
}

function slotOf(
  seeding: { seeds: readonly { teamId: TeamId; slot: number | null }[] },
  teamId: TeamId,
): number {
  const seed = seeding.seeds.find((s) => s.teamId === teamId);
  if (!seed || seed.slot === null) throw new Error(`slot not assigned: ${teamId}`);
  return seed.slot;
}

describe('standardBracketOrder / meetingRound（設計書 8.3）', () => {
  it('S=8 の標準順序は 1,8,4,5,2,7,3,6', () => {
    expect(standardBracketOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it('S=2 と S=4 の標準順序', () => {
    expect(standardBracketOrder(2)).toEqual([1, 2]);
    expect(standardBracketOrder(4)).toEqual([1, 4, 2, 3]);
  });

  it('meetingRound は floor(log2(p xor q)) + 1', () => {
    expect(meetingRound(0, 1)).toBe(1);
    expect(meetingRound(0, 3)).toBe(2);
    expect(meetingRound(0, 7)).toBe(3);
    expect(meetingRound(4, 5)).toBe(1);
  });
});

describe('seedBracket（設計書 8.1〜8.3）', () => {
  it('4組×上位2 → 同組の1位と2位が決勝まで当たらない', () => {
    const groups = ['A', 'B', 'C', 'D'].map((n) => group(n));
    const seeding = seedBracket(
      groups,
      { advancePerGroup: 2, wildcards: 0, seeding: 'standard' },
      createRng(1),
    );

    expect(seeding.size).toBe(8);
    expect(seeding.byeTeamIds).toEqual([]);
    const finalRound = Math.log2(seeding.size);
    for (const name of ['A', 'B', 'C', 'D']) {
      expect(meetingRound(slotOf(seeding, `${name}1`), slotOf(seeding, `${name}2`)), name).toBe(
        finalRound,
      );
    }
  });

  it('3組×上位2（6チーム）→ 8枠・BYE2・BYEは1位シード上位2チーム', () => {
    const groups = ['A', 'B', 'C'].map((n) => group(n));
    const seeding = seedBracket(
      groups,
      { advancePerGroup: 2, wildcards: 0, seeding: 'standard' },
      createRng(1),
    );

    expect(seeding.size).toBe(8);
    expect(seeding.slots.filter((s) => s === null)).toHaveLength(2);
    expect(seeding.byeTeamIds).toEqual(['A1', 'B1']);
    const byeSeeds = seeding.seeds.filter((s) => seeding.byeTeamIds.includes(s.teamId));
    expect(byeSeeds.map((s) => s.seedNo)).toEqual([1, 2]);
    expect(byeSeeds.every((s) => s.groupRank === 1)).toBe(true);
  });

  it('5組×上位2＋WC2（12チーム）→ 16枠・BYE4・同組が1回戦で当たらない', () => {
    // C組の3位だけ成績が良い → WCは C3 と（同成績のうち組名順で）A3
    const groups = ['A', 'B', 'C', 'D', 'E'].map((n) =>
      n === 'C' ? group(n, { thirdWins: 2 }) : group(n),
    );
    const seeding = seedBracket(
      groups,
      { advancePerGroup: 2, wildcards: 2, seeding: 'standard' },
      createRng(1),
    );

    expect(seeding.size).toBe(16);
    expect(seeding.seeds).toHaveLength(12);
    expect(seeding.byeTeamIds).toHaveLength(4);
    expect(seeding.seeds.filter((s) => s.isWildcard).map((s) => s.teamId)).toEqual(['C3', 'A3']);
    expect(seeding.seeds.filter((s) => s.seedNo <= 4).map((s) => s.teamId).sort()).toEqual(
      [...seeding.byeTeamIds].sort(),
    );

    const groupOf = new Map(seeding.seeds.map((s) => [s.teamId, s.groupId]));
    for (let i = 0; i < seeding.size; i += 2) {
      const a = seeding.slots[i];
      const b = seeding.slots[i + 1];
      if (a === null || a === undefined || b === null || b === undefined) continue;
      expect(groupOf.get(a), `${a} vs ${b}`).not.toBe(groupOf.get(b));
    }
  });

  it('進出ラインに未決着の同順位があれば例外（7.5 で解消してから生成する）', () => {
    const tied: GroupStanding = {
      groupId: 'g-A',
      name: 'A',
      rows: [
        row('A1', 1, { wins: 3, played: 3, legsWon: 6, legsLost: 1 }),
        { ...row('A2', 2, { wins: 2, played: 3, legsWon: 5, legsLost: 3 }), tied: true, decidedBy: null },
        { ...row('A3', 2, { wins: 2, played: 3, legsWon: 5, legsLost: 3 }), tied: true, decidedBy: null },
      ],
    };
    expect(() =>
      seedBracket([tied, group('B')], { advancePerGroup: 2, wildcards: 0, seeding: 'standard' }, createRng(1)),
    ).toThrow(DomainError);
  });

  it('別のグループに同じ teamId があれば例外', () => {
    const a = group('A');
    const duplicated: GroupStanding = {
      groupId: 'g-B',
      name: 'B',
      rows: [
        { ...row('A1', 1, { wins: 3, played: 3, legsWon: 6, legsLost: 1 }) },
        row('B2', 2, { wins: 2, played: 3, legsWon: 5, legsLost: 3 }),
        row('B3', 3, { wins: 1, played: 3, legsWon: 3, legsLost: 5 }),
      ],
    };
    expect(() =>
      seedBracket([a, duplicated], { advancePerGroup: 2, wildcards: 0, seeding: 'standard' }, createRng(1)),
    ).toThrow(DomainError);
  });

  it('同じグループ内に同じ teamId があれば例外', () => {
    const duplicated: GroupStanding = {
      groupId: 'g-A',
      name: 'A',
      rows: [
        row('A1', 1, { wins: 3, played: 3, legsWon: 6, legsLost: 1 }),
        row('A1', 2, { wins: 2, played: 3, legsWon: 5, legsLost: 3 }),
      ],
    };
    expect(() =>
      seedBracket([duplicated, group('B')], { advancePerGroup: 2, wildcards: 0, seeding: 'standard' }, createRng(1)),
    ).toThrow(DomainError);
  });

  it('進出数に足りないグループがあれば例外', () => {
    const small: GroupStanding = {
      groupId: 'g-A',
      name: 'A',
      rows: [row('A1', 1, { wins: 1, played: 1, legsWon: 2, legsLost: 0 })],
    };
    expect(() =>
      seedBracket([small, group('B')], { advancePerGroup: 2, wildcards: 0, seeding: 'standard' }, createRng(1)),
    ).toThrow(DomainError);
  });

  it('クロス固定は 8.4 の例（A1-B2、C1-D2、B1-A2、D1-C2）を再現する', () => {
    const groups = ['A', 'B', 'C', 'D'].map((n) => group(n));
    const seeding = seedBracket(
      groups,
      { advancePerGroup: 2, wildcards: 0, seeding: 'cross' },
      createRng(1),
    );
    expect(seeding.slots).toEqual(['A1', 'B2', 'C1', 'D2', 'B1', 'A2', 'D1', 'C2']);
  });

  it('クロス固定は仕様に定義のない構成では例外', () => {
    const groups = ['A', 'B', 'C'].map((n) => group(n));
    expect(() =>
      seedBracket(groups, { advancePerGroup: 2, wildcards: 0, seeding: 'cross' }, createRng(1)),
    ).toThrow(DomainError);
  });

  it('抽選方式も同組の1回戦回避を満たし、同じシードなら同じ結果', () => {
    const groups = ['A', 'B', 'C', 'D'].map((n) => group(n));
    const config = { advancePerGroup: 2, wildcards: 0, seeding: 'lottery' as const };
    const first = seedBracket(groups, config, createRng(31));
    const second = seedBracket(groups, config, createRng(31));
    expect(first.slots).toEqual(second.slots);

    const groupOf = new Map(first.seeds.map((s) => [s.teamId, s.groupId]));
    for (let i = 0; i < first.size; i += 2) {
      const a = first.slots[i];
      const b = first.slots[i + 1];
      if (!a || !b) continue;
      expect(groupOf.get(a)).not.toBe(groupOf.get(b));
    }
  });

  it('試合数0（全試合が無効）のグループも比較できる', () => {
    const empty: GroupStanding = {
      groupId: 'g-Z',
      name: 'Z',
      rows: [
        row('Z1', 1, { wins: 0, played: 0, legsWon: 0, legsLost: 0 }),
        row('Z2', 2, { wins: 0, played: 0, legsWon: 0, legsLost: 0 }),
      ],
    };
    const seeding = seedBracket(
      [group('A'), empty],
      { advancePerGroup: 2, wildcards: 0, seeding: 'standard' },
      createRng(1),
    );
    // 勝率が高いA組の1位が第1シード、試合数0のZ組は下位
    expect(seeding.seeds.map((seed) => seed.teamId)).toEqual(['A1', 'Z1', 'A2', 'Z2']);
  });

  it('1組だけから進出する構成では1回戦の同組対戦を避けられないが例外にはしない', () => {
    const seeding = seedBracket(
      [
        {
          groupId: 'g-A',
          name: 'A',
          rows: [
            row('A1', 1, { wins: 3, played: 3, legsWon: 6, legsLost: 1 }),
            row('A2', 2, { wins: 2, played: 3, legsWon: 5, legsLost: 3 }),
            row('A3', 3, { wins: 1, played: 3, legsWon: 3, legsLost: 5 }),
            row('A4', 4, { wins: 0, played: 3, legsWon: 1, legsLost: 6 }),
          ],
        },
      ],
      { advancePerGroup: 4, wildcards: 0, seeding: 'standard' },
      createRng(1),
    );
    expect(seeding.size).toBe(4);
    expect([...seeding.slots].sort()).toEqual(['A1', 'A2', 'A3', 'A4']);
  });

  it('手動方式は空のブラケットとシード表を返す', () => {
    const groups = ['A', 'B'].map((n) => group(n));
    const seeding = seedBracket(
      groups,
      { advancePerGroup: 2, wildcards: 0, seeding: 'manual' },
      createRng(1),
    );
    expect(seeding.size).toBe(4);
    expect(seeding.slots).toEqual([null, null, null, null]);
    expect(seeding.seeds).toHaveLength(4);
  });
});
