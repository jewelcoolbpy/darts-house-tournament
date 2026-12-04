import { describe, expect, it } from 'vitest';

import type { MatchResult, RankOverride, StandingRow, TeamId } from '../types';
import { DEFAULT_TIEBREAKERS, toCriteria } from '../types';
import { computeStandings } from './computeStandings';

/** 確定済みの試合 */
function done(teamA: TeamId, legsA: number, legsB: number, teamB: TeamId): MatchResult {
  return { teamA, teamB, legsA, legsB, status: 'completed' };
}

function pending(teamA: TeamId, teamB: TeamId): MatchResult {
  return { teamA, teamB, legsA: null, legsB: null, status: 'pending' };
}

function rowOf(rows: readonly StandingRow[], teamId: TeamId): StandingRow {
  const row = rows.find((r) => r.teamId === teamId);
  if (!row) throw new Error(`row not found: ${teamId}`);
  return row;
}

function order(rows: readonly StandingRow[]): TeamId[] {
  return rows.map((r) => r.teamId);
}

const defaults = toCriteria(DEFAULT_TIEBREAKERS);

describe('computeStandings 集計値（設計書 7.1）', () => {
  it('確定済み試合だけを集計し、残り試合数を予定試合数から出す', () => {
    const rows = computeStandings(
      ['A', 'B', 'C'],
      [done('A', 2, 1, 'B'), pending('A', 'C'), pending('B', 'C')],
      defaults,
      [],
    );

    const a = rowOf(rows, 'A');
    expect(a.played).toBe(1);
    expect(a.wins).toBe(1);
    expect(a.losses).toBe(0);
    expect(a.legsWon).toBe(2);
    expect(a.legsLost).toBe(1);
    expect(a.legDiff).toBe(1);
    expect(a.remaining).toBe(1);
    expect(a.winRate).toBeCloseTo(1);

    const c = rowOf(rows, 'C');
    expect(c.played).toBe(0);
    expect(c.winRate).toBe(0);
    expect(c.legRate).toBe(0);
    expect(c.remaining).toBe(2);
  });

  it('取消（cancelled）の試合は集計も予定試合数も対象外（F-806 の無効）', () => {
    const rows = computeStandings(
      ['A', 'B', 'C'],
      [done('A', 2, 0, 'B'), { ...pending('A', 'C'), status: 'cancelled' }],
      defaults,
      [],
    );
    const a = rowOf(rows, 'A');
    expect(a.played).toBe(1);
    expect(a.remaining).toBe(0);
  });

  it('不戦勝（walkover）は勝敗に数え、LEGが null なら LEG集計に含めない', () => {
    const rows = computeStandings(
      ['A', 'B'],
      [{ teamA: 'A', teamB: 'B', legsA: null, legsB: null, status: 'walkover', winnerTeamId: 'A' }],
      defaults,
      [],
    );
    expect(rowOf(rows, 'A').wins).toBe(1);
    expect(rowOf(rows, 'A').legsWon).toBe(0);
    expect(rowOf(rows, 'B').losses).toBe(1);
  });

  it('引き分けは draws に数え、勝率に 0.5 として入る', () => {
    const rows = computeStandings(['A', 'B'], [done('A', 2, 2, 'B')], defaults, []);
    expect(rowOf(rows, 'A').draws).toBe(1);
    expect(rowOf(rows, 'A').winRate).toBeCloseTo(0.5);
  });

  it('確定済みなのに勝敗を判定できない試合は例外', () => {
    expect(() =>
      computeStandings(
        ['A', 'B'],
        [{ teamA: 'A', teamB: 'B', legsA: null, legsB: null, status: 'completed' }],
        defaults,
        [],
      ),
    ).toThrow();
  });

  it('winnerTeamId が対戦チーム以外なら例外', () => {
    expect(() =>
      computeStandings(
        ['A', 'B'],
        [{ teamA: 'A', teamB: 'B', legsA: null, legsB: null, status: 'walkover', winnerTeamId: 'X' }],
        defaults,
        [],
      ),
    ).toThrow();
  });
});

describe('computeStandings 順位決定（設計書 7.2〜7.6）', () => {
  it('勝数だけで決まる場合は順当な順位・decidedBy=wins', () => {
    const rows = computeStandings(
      ['A', 'B', 'C'],
      [done('A', 2, 0, 'B'), done('A', 2, 0, 'C'), done('B', 2, 0, 'C')],
      defaults,
      [],
    );
    expect(order(rows)).toEqual(['A', 'B', 'C']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.decidedBy)).toEqual(['wins', 'wins', 'wins']);
    expect(rows.every((r) => !r.tied)).toBe(true);
  });

  it('勝数・負数が同じで勝ちLEGで決まる場合は decidedBy=legsWon', () => {
    const rows = computeStandings(
      ['A', 'B', 'C', 'D'],
      [
        done('A', 1, 2, 'B'),
        done('A', 2, 1, 'C'),
        done('A', 2, 1, 'D'),
        done('B', 2, 0, 'C'),
        done('B', 0, 2, 'D'),
        done('C', 2, 1, 'D'),
      ],
      defaults,
      [],
    );
    expect(order(rows)).toEqual(['A', 'B', 'D', 'C']);
    expect(rowOf(rows, 'A').decidedBy).toBe('legsWon');
    expect(rowOf(rows, 'B').decidedBy).toBe('legsWon');
  });

  it('2チーム完全同率で直接対決があれば勝者が上（decidedBy=headToHead）', () => {
    const rows = computeStandings(
      ['A', 'B', 'C', 'D'],
      [
        done('A', 2, 1, 'B'),
        done('A', 1, 2, 'C'),
        done('A', 2, 0, 'D'),
        done('B', 2, 0, 'C'),
        done('B', 2, 1, 'D'),
        done('C', 2, 0, 'D'),
      ],
      defaults,
      [],
    );
    const a = rowOf(rows, 'A');
    const b = rowOf(rows, 'B');
    expect(a.wins).toBe(b.wins);
    expect(a.losses).toBe(b.losses);
    expect(a.legsWon).toBe(b.legsWon);
    expect(a.legsLost).toBe(b.legsLost);
    expect(a.rank).toBe(1);
    expect(b.rank).toBe(2);
    expect(a.decidedBy).toBe('headToHead');
    expect(b.decidedBy).toBe('headToHead');
  });

  it('2チーム完全同率で×（未対戦）なら同順位・未決着', () => {
    const rows = computeStandings(
      ['A', 'B', 'C', 'D'],
      [done('A', 2, 0, 'C'), done('A', 1, 2, 'D'), done('B', 2, 0, 'C'), done('B', 1, 2, 'D')],
      defaults,
      [],
    );
    const a = rowOf(rows, 'A');
    const b = rowOf(rows, 'B');
    expect(a.rank).toBe(2);
    expect(b.rank).toBe(2);
    expect(a.tied).toBe(true);
    expect(b.tied).toBe(true);
    expect(a.decidedBy).toBeNull();
    // 同率の次の順位は飛ばす
    expect(rowOf(rows, 'C').rank).toBe(4);
  });

  it('3すくみ（設計書 7.6）は3チーム同順位になる', () => {
    const rows = computeStandings(
      ['A', 'B', 'C', 'D', 'E'],
      [
        done('A', 2, 1, 'B'),
        done('B', 2, 1, 'C'),
        done('C', 2, 1, 'A'),
        done('A', 2, 0, 'D'),
        done('A', 2, 1, 'E'),
        done('B', 2, 1, 'D'),
        done('B', 2, 0, 'E'),
        done('C', 2, 0, 'D'),
        done('C', 2, 1, 'E'),
        done('D', 2, 1, 'E'),
      ],
      defaults,
      [],
    );

    for (const teamId of ['A', 'B', 'C']) {
      const row = rowOf(rows, teamId);
      expect(row.wins, teamId).toBe(3);
      expect(row.losses, teamId).toBe(1);
      expect(row.legsWon, teamId).toBe(7);
      expect(row.legsLost, teamId).toBe(4);
      expect(row.rank, teamId).toBe(1);
      expect(row.tied, teamId).toBe(true);
      expect(row.decidedBy, teamId).toBeNull();
    }
    expect(rowOf(rows, 'D').rank).toBe(4);
    expect(rowOf(rows, 'E').rank).toBe(5);
  });

  it('既定のタイブレーク順でも、ミニリーグで1チーム抜け出し→残り2チームは直接対決で決まる', () => {
    // 3LEG先取。A,B,C は 2勝2敗・勝ちLEG8・負けLEG8 で完全同率になり headToHead に進む。
    // ミニリーグ（巡回）のLEG差は C:+2 / A:-1 / B:-1 → C が抜け出し、残る A,B は直接対決（A が 3-1 で勝ち）
    const rows = computeStandings(
      ['A', 'B', 'C', 'D', 'E'],
      [
        done('A', 3, 1, 'B'),
        done('B', 3, 2, 'C'),
        done('C', 3, 0, 'A'),
        done('A', 3, 1, 'D'),
        done('A', 2, 3, 'E'),
        done('B', 3, 0, 'D'),
        done('B', 1, 3, 'E'),
        done('C', 3, 2, 'D'),
        done('C', 0, 3, 'E'),
        done('E', 3, 0, 'D'),
      ],
      defaults,
      [],
    );

    for (const teamId of ['A', 'B', 'C']) {
      const row = rowOf(rows, teamId);
      expect(row.wins, teamId).toBe(2);
      expect(row.losses, teamId).toBe(2);
      expect(row.legsWon, teamId).toBe(8);
      expect(row.legsLost, teamId).toBe(8);
      expect(row.tied, teamId).toBe(false);
      expect(row.decidedBy, teamId).toBe('headToHead');
    }
    expect(rows.every((r) => !r.rateSubstituted)).toBe(true);
    expect(order(rows)).toEqual(['E', 'C', 'A', 'B', 'D']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('ミニリーグで1チームが抜け出し、残り2チームは直接対決で決まる（7.3 の再帰）', () => {
    // 3LEG先取。A>B(3-1), B>C(3-2), C>A(3-0) の巡回。ミニリーグのLEG差は C:+2, A:-1, B:-1
    const rows = computeStandings(
      ['A', 'B', 'C'],
      [done('A', 3, 1, 'B'), done('B', 3, 2, 'C'), done('C', 3, 0, 'A')],
      toCriteria(['wins', 'headToHead']),
      [],
    );
    expect(order(rows)).toEqual(['C', 'A', 'B']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.decidedBy)).toEqual(['headToHead', 'headToHead', 'headToHead']);
    expect(rows.every((r) => !r.tied)).toBe(true);
  });

  it('rank_overrides があれば上書き順が反映され decidedBy=manual', () => {
    const overrides: RankOverride[] = [
      { orderedTeamIds: ['B', 'C', 'A'], method: 'lottery' },
    ];
    const rows = computeStandings(
      ['A', 'B', 'C', 'D', 'E'],
      [
        done('A', 2, 1, 'B'),
        done('B', 2, 1, 'C'),
        done('C', 2, 1, 'A'),
        done('A', 2, 0, 'D'),
        done('A', 2, 1, 'E'),
        done('B', 2, 1, 'D'),
        done('B', 2, 0, 'E'),
        done('C', 2, 0, 'D'),
        done('C', 2, 1, 'E'),
        done('D', 2, 1, 'E'),
      ],
      defaults,
      overrides,
    );
    expect(order(rows).slice(0, 3)).toEqual(['B', 'C', 'A']);
    expect(rows.slice(0, 3).map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rows.slice(0, 3).map((r) => r.decidedBy)).toEqual(['manual', 'manual', 'manual']);
    expect(rows.slice(0, 3).every((r) => !r.tied)).toBe(true);
  });

  it('並んだチーム全員を含まない rank_overrides は適用しない', () => {
    const rows = computeStandings(
      ['A', 'B', 'C', 'D'],
      [done('A', 2, 0, 'C'), done('A', 1, 2, 'D'), done('B', 2, 0, 'C'), done('B', 1, 2, 'D')],
      defaults,
      [{ orderedTeamIds: ['A'], method: 'manual' }],
    );
    expect(rowOf(rows, 'A').tied).toBe(true);
    expect(rowOf(rows, 'B').tied).toBe(true);
  });

  it('rank_overrides に同じチームが2回入っていれば例外（順位行が壊れないように）', () => {
    expect(() =>
      computeStandings(
        ['A', 'B', 'C', 'D'],
        [done('A', 2, 0, 'C'), done('A', 1, 2, 'D'), done('B', 2, 0, 'C'), done('B', 1, 2, 'D')],
        defaults,
        [{ orderedTeamIds: ['A', 'A', 'B'], method: 'lottery' }],
      ),
    ).toThrow();
  });

  it('teams に同じチームが2回入っていれば例外', () => {
    expect(() => computeStandings(['A', 'A'], [], defaults, [])).toThrow();
  });

  it('予定試合数が不揃いなら勝率へ自動置換する（設計書 7.2 / 6.2）', () => {
    // T1 は4試合、ほかは2試合。勝数だけなら T1(3勝) が1位だが、勝率なら T4(2勝0敗) が1位
    const rows = computeStandings(
      ['T1', 'T2', 'T3', 'T4', 'T5'],
      [
        done('T1', 2, 0, 'T2'),
        done('T1', 2, 0, 'T3'),
        done('T1', 2, 0, 'T5'),
        done('T1', 1, 2, 'T4'),
        done('T2', 2, 1, 'T3'),
        done('T4', 2, 0, 'T5'),
      ],
      defaults,
      [],
    );

    expect(rows.every((r) => r.rateSubstituted)).toBe(true);
    expect(order(rows)).toEqual(['T4', 'T1', 'T2', 'T3', 'T5']);
    expect(rowOf(rows, 'T4').decidedBy).toBe('winRate');
    expect(rowOf(rows, 'T1').wins).toBe(3);
  });

  it('予定試合数が揃っていれば置換しない', () => {
    const rows = computeStandings(
      ['A', 'B', 'C'],
      [done('A', 2, 0, 'B'), done('A', 2, 0, 'C'), done('B', 2, 0, 'C')],
      defaults,
      [],
    );
    expect(rows.every((r) => !r.rateSubstituted)).toBe(true);
  });

  it('不完全なミニリーグは既定では使わず次の項目へ進む', () => {
    // A と B は未対戦。headToHead では決まらないので legsWon で決まる
    const rows = computeStandings(
      ['A', 'B', 'C', 'D'],
      [done('A', 2, 0, 'C'), done('A', 2, 1, 'D'), done('B', 2, 1, 'C'), done('B', 2, 1, 'D')],
      toCriteria(['wins', 'headToHead', 'legsWon', 'legsLost']),
      [],
    );
    expect(order(rows).slice(0, 2)).toEqual(['A', 'B']);
    expect(rowOf(rows, 'A').decidedBy).toBe('legsLost');
  });

  it('allowIncompleteHeadToHead=true なら不完全なミニリーグの勝率で比べる', () => {
    // 6チーム・各3試合（予定試合数は揃っている）。A,B,C が 2勝1敗で並び、A-C は未対戦。
    // ミニリーグ内の勝率は A 1/1=1.0、B 1/2=0.5、C 0/1=0
    const matches = [
      done('A', 2, 0, 'B'),
      done('B', 2, 0, 'C'),
      done('A', 2, 0, 'F'),
      done('D', 2, 0, 'A'),
      done('B', 2, 0, 'E'),
      done('C', 2, 0, 'D'),
      done('C', 2, 0, 'F'),
      done('E', 2, 0, 'D'),
      done('F', 2, 0, 'E'),
    ];
    const teams = ['A', 'B', 'C', 'D', 'E', 'F'];
    const criteria = toCriteria(['wins', 'losses', 'headToHead']);

    const rows = computeStandings(teams, matches, criteria, [], {
      allowIncompleteHeadToHead: true,
    });
    expect(rows.every((r) => !r.rateSubstituted)).toBe(true);
    expect(order(rows).slice(0, 3)).toEqual(['A', 'B', 'C']);
    expect(rowOf(rows, 'A').decidedBy).toBe('headToHead');

    // 既定（false）では不完全なミニリーグを使わないので 2勝1敗の3チームは同順位のまま
    const strict = computeStandings(teams, matches, criteria, []);
    expect(rowOf(strict, 'A').rank).toBe(1);
    expect(rowOf(strict, 'B').rank).toBe(1);
    expect(rowOf(strict, 'C').rank).toBe(1);
    expect(rowOf(strict, 'A').tied).toBe(true);
  });

  it('試合中（in_progress）の試合は集計せず予定試合数にだけ数える', () => {
    const rows = computeStandings(
      ['A', 'B'],
      [{ teamA: 'A', teamB: 'B', legsA: null, legsB: null, status: 'in_progress' }],
      defaults,
      [],
    );
    expect(rowOf(rows, 'A').played).toBe(0);
    expect(rowOf(rows, 'A').remaining).toBe(1);
  });

  it('stats 項目は F-506 未実装なので差がつかない', () => {
    const rows = computeStandings(
      ['A', 'B'],
      [done('A', 2, 0, 'B')],
      toCriteria(['stats']),
      [],
    );
    expect(rowOf(rows, 'A').tied).toBe(true);
    expect(rowOf(rows, 'B').tied).toBe(true);
  });

  it('LEGが0どうしのLEG取得率は同値として扱う', () => {
    const rows = computeStandings(
      ['A', 'B'],
      [
        { teamA: 'A', teamB: 'B', legsA: null, legsB: null, status: 'walkover', winnerTeamId: 'A' },
      ],
      toCriteria(['legRate']),
      [],
    );
    expect(rows.every((r) => r.legRate === 0)).toBe(true);
    expect(rows.every((r) => r.tied)).toBe(true);
  });

  it('チームが0件なら空配列', () => {
    expect(computeStandings([], [], defaults, [])).toEqual([]);
  });
});
