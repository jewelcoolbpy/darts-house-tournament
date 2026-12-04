import { describe, expect, it } from 'vitest';

import { createRng } from '../rng';
import type { BracketMatch, BracketSeeding, StandingRow, TeamId } from '../types';
import { buildBracket } from './buildBracket';
import { seedBracket } from './seedBracket';

function row(teamId: TeamId, rank: number, wins: number): StandingRow {
  return {
    teamId,
    rank,
    played: 3,
    wins,
    losses: 3 - wins,
    draws: 0,
    legsWon: wins * 2,
    legsLost: (3 - wins) * 2,
    legDiff: wins * 2 - (3 - wins) * 2,
    winRate: wins / 3,
    legRate: 0.5,
    remaining: 0,
    decidedBy: 'wins',
    tied: false,
    rateSubstituted: false,
  };
}

function groupOf(name: string, size: number): { groupId: string; name: string; rows: StandingRow[] } {
  return {
    groupId: `g-${name}`,
    name,
    rows: Array.from({ length: size }, (_, i) => row(`${name}${i + 1}`, i + 1, 3 - i)),
  };
}

function seedingFor(groupNames: readonly string[], advancePerGroup: number): BracketSeeding {
  return seedBracket(
    groupNames.map((n) => groupOf(n, 3)),
    { advancePerGroup, wildcards: 0, seeding: 'standard' },
    createRng(1),
  );
}

function byKey(matches: readonly BracketMatch[], key: string): BracketMatch {
  const match = matches.find((m) => m.key === key);
  if (!match) throw new Error(`match not found: ${key}`);
  return match;
}

describe('buildBracket の入力検証', () => {
  it('枠が2のべき乗でなければ例外', () => {
    expect(() =>
      buildBracket({ size: 6, slots: new Array(6).fill(null), seeds: [], byeTeamIds: [] }, {
        thirdPlace: false,
      }),
    ).toThrow();
  });

  it('slots の長さが枠と違えば例外', () => {
    expect(() =>
      buildBracket({ size: 4, slots: [null, null], seeds: [], byeTeamIds: [] }, {
        thirdPlace: false,
      }),
    ).toThrow();
  });

  it('1回戦で両側が空の試合があれば例外', () => {
    expect(() =>
      buildBracket({ size: 4, slots: ['A', 'B', null, null], seeds: [], byeTeamIds: [] }, {
        thirdPlace: false,
      }),
    ).toThrow();
  });

  it('2チームなら決勝1試合だけで、3位決定戦は作らない', () => {
    const matches = buildBracket(
      { size: 2, slots: ['A', 'B'], seeds: [], byeTeamIds: [] },
      { thirdPlace: true },
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.round.kind).toBe('final');
    expect(matches.some((m) => m.isThirdPlace)).toBe(false);
  });
});

describe('buildBracket（設計書 8.5）', () => {
  it('4チームなら準決勝2試合＋決勝1試合を作り、勝者の進む枠を設定する', () => {
    const seeding = seedingFor(['A', 'B'], 2);
    const matches = buildBracket(seeding, { thirdPlace: false });

    expect(seeding.size).toBe(4);
    expect(matches).toHaveLength(3);

    const semis = matches.filter((m) => m.roundNo === 1);
    const final = byKey(matches, 'r2p0');
    expect(semis).toHaveLength(2);
    expect(semis.map((m) => m.nextMatchKey)).toEqual([final.key, final.key]);
    expect(semis.map((m) => m.nextSlot)).toEqual(['a', 'b']);
    expect(final.nextMatchKey).toBeNull();
    expect(final.teamA).toBeNull();
    expect(final.teamB).toBeNull();
  });

  it('ラウンド名は残りチーム数から決まる（8チームなら準々決勝→準決勝→決勝）', () => {
    const matches = buildBracket(seedingFor(['A', 'B', 'C', 'D'], 2), { thirdPlace: false });
    const kinds = [1, 2, 3].map(
      (roundNo) => matches.find((m) => m.roundNo === roundNo)?.round.kind,
    );
    expect(kinds).toEqual(['quarter_final', 'semi_final', 'final']);
  });

  it('16枠なら1回戦→準々決勝→準決勝→決勝', () => {
    const matches = buildBracket(seedingFor(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], 2), {
      thirdPlace: false,
    });
    const first = matches.find((m) => m.roundNo === 1);
    expect(first?.round).toEqual({ kind: 'round', roundNo: 1 });
    expect(matches.find((m) => m.roundNo === 2)?.round.kind).toBe('quarter_final');
    expect(matches.find((m) => m.roundNo === 4)?.round.kind).toBe('final');
  });

  it('3位決定戦ありなら準決勝の敗者の枠を設定し、決勝の直前に並べる', () => {
    const matches = buildBracket(seedingFor(['A', 'B', 'C', 'D'], 2), { thirdPlace: true });

    const third = matches.find((m) => m.isThirdPlace);
    expect(third).toBeDefined();
    const semis = matches.filter((m) => m.round.kind === 'semi_final');
    expect(semis).toHaveLength(2);
    expect(semis.map((m) => m.loserNextMatchKey)).toEqual([third?.key, third?.key]);
    expect(semis.map((m) => m.loserNextSlot)).toEqual(['a', 'b']);

    const keys = matches.map((m) => m.key);
    const finalMatch = matches.find((m) => m.round.kind === 'final' && !m.isThirdPlace);
    expect(keys.indexOf(third?.key ?? '')).toBe(keys.indexOf(finalMatch?.key ?? '') - 1);
  });

  it('準決勝以外の試合は敗者の枠を持たない', () => {
    const matches = buildBracket(seedingFor(['A', 'B', 'C', 'D'], 2), { thirdPlace: true });
    for (const match of matches.filter((m) => m.round.kind !== 'semi_final')) {
      expect(match.loserNextMatchKey, match.key).toBeNull();
    }
  });

  it('BYE の試合は不戦勝として完了扱いにし、勝者を次の試合へ入れる', () => {
    const seeding = seedBracket(
      [groupOf('A', 3), groupOf('B', 3), groupOf('C', 3)],
      { advancePerGroup: 2, wildcards: 0, seeding: 'standard' },
      createRng(1),
    );
    const matches = buildBracket(seeding, { thirdPlace: false });

    const byeMatches = matches.filter((m) => m.isBye);
    expect(byeMatches).toHaveLength(2);
    for (const bye of byeMatches) {
      expect(bye.status).toBe('walkover');
      expect(bye.winnerTeamId).not.toBeNull();
      // 勝者が次の試合の枠に入っている
      const next = byKey(matches, bye.nextMatchKey ?? '');
      const slot = bye.nextSlot === 'a' ? next.teamA : next.teamB;
      expect(slot).toBe(bye.winnerTeamId);
    }
  });

  it('BYE以外の1回戦は両チームが決まっていて pending', () => {
    const matches = buildBracket(seedingFor(['A', 'B', 'C', 'D'], 2), { thirdPlace: false });
    for (const match of matches.filter((m) => m.roundNo === 1)) {
      expect(match.teamA, match.key).not.toBeNull();
      expect(match.teamB, match.key).not.toBeNull();
      expect(match.status).toBe('pending');
    }
  });

  it('全試合が決勝から到達可能で、各試合の next はただ1つ', () => {
    const matches = buildBracket(seedingFor(['A', 'B', 'C', 'D'], 2), { thirdPlace: true });
    const finals = matches.filter((m) => m.nextMatchKey === null);
    expect(finals.map((m) => m.key).sort()).toEqual(
      matches.filter((m) => m.round.kind === 'final' || m.isThirdPlace).map((m) => m.key).sort(),
    );
    for (const match of matches) {
      const sameNext = matches.filter(
        (other) => other.nextMatchKey === match.key && other.nextSlot === 'a',
      );
      expect(sameNext.length, match.key).toBeLessThanOrEqual(1);
    }
  });
});
