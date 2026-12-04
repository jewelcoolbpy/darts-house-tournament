import { describe, expect, it } from 'vitest';

import { assignGroups } from '../grouping/assignGroups';
import { buildPairs } from '../roundRobin/buildPairs';
import { createRng } from '../rng';
import type { TimetableBoard, TimetableMatch } from '../types';
import { buildTimetable } from './buildTimetable';

/** 28チーム・4組・各4試合のグループ試合を作る */
function groupMatches(): { matches: TimetableMatch[] } {
  const rng = createRng(7);
  const teams = Array.from({ length: 28 }, (_, i) => ({ id: `t${i + 1}`, entryNo: i + 1 }));
  const groups = assignGroups(
    teams,
    { groupCount: 4, capacity: 7, distribution: 'even', assignMethod: 'entry_order' },
    rng,
  );
  const matches: TimetableMatch[] = [];
  let n = 0;
  groups.forEach((g, gi) => {
    const pairs = buildPairs(g.teamIds.length, 4, createRng(100 + gi));
    for (const [a, b] of pairs) {
      matches.push({ id: `m${++n}`, teamA: g.teamIds[a] ?? '', teamB: g.teamIds[b] ?? '', groupId: `g${gi}` });
    }
  });
  return { matches };
}

function sharedBoards(count: number): TimetableBoard[] {
  return Array.from({ length: count }, (_, i) => ({ id: `b${i + 1}`, groupIds: null }));
}

interface RoundStats {
  dupInRound: number;
  backToBack: number;
  maxPerRound: number;
}

function analyze(matches: readonly TimetableMatch[], tt: { slots: readonly { matchId: string; round: number }[]; rounds: number }): RoundStats {
  const byId = new Map(matches.map((m) => [m.id, m]));
  const byRound = new Map<number, string[]>();
  for (const s of tt.slots) {
    if (!byRound.has(s.round)) byRound.set(s.round, []);
    byRound.get(s.round)?.push(s.matchId);
  }
  let dupInRound = 0;
  let backToBack = 0;
  let maxPerRound = 0;
  let prev = new Set<string>();
  for (let r = 1; r <= tt.rounds; r++) {
    const ids = byRound.get(r) ?? [];
    maxPerRound = Math.max(maxPerRound, ids.length);
    const teamsThis = new Set<string>();
    const counts = new Map<string, number>();
    for (const id of ids) {
      const m = byId.get(id);
      if (!m) continue;
      for (const t of [m.teamA, m.teamB]) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
        teamsThis.add(t);
      }
    }
    for (const [, c] of counts) if (c > 1) dupInRound++;
    for (const t of teamsThis) if (prev.has(t)) backToBack++;
    prev = teamsThis;
  }
  return { dupInRound, backToBack, maxPerRound };
}

describe('buildTimetable（設計書 9.2b）', () => {
  it('28チーム・4組・各4試合・4台 → 14巡、同一巡に同チームなし、全試合配置', () => {
    const { matches } = groupMatches();
    const tt = buildTimetable(matches, sharedBoards(4), { startAt: 0, minutesPerMatch: 12 });

    expect(matches).toHaveLength(56);
    expect(tt.rounds).toBe(14);
    expect(tt.slots).toHaveLength(56);
    const stats = analyze(matches, tt);
    expect(stats.dupInRound).toBe(0);
    expect(stats.maxPerRound).toBeLessThanOrEqual(4);
    // 2巡続けて試合をするチームがいない（このケースでは可能）
    expect(stats.backToBack).toBe(0);
  });

  it('1台のみ → 全試合が1台に順に並ぶ（巡＝試合数）', () => {
    const { matches } = groupMatches();
    const tt = buildTimetable(matches, sharedBoards(1), { startAt: 0, minutesPerMatch: 10 });
    expect(tt.rounds).toBe(matches.length);
    expect(tt.slots).toHaveLength(matches.length);
    // 1巡1試合
    expect(analyze(matches, tt).maxPerRound).toBe(1);
  });

  it('予定開始時刻は巡ごとに目安分だけ進み、終了見込みを返す', () => {
    const { matches } = groupMatches();
    const start = Date.UTC(2026, 11, 5, 10, 30); // 10:30
    const tt = buildTimetable(matches, sharedBoards(4), { startAt: start, minutesPerMatch: 12 });
    const round1 = tt.slots.filter((s) => s.round === 1);
    const round2 = tt.slots.filter((s) => s.round === 2);
    expect(round1.every((s) => s.plannedStartAt === start)).toBe(true);
    expect(round2.every((s) => s.plannedStartAt === start + 12 * 60_000)).toBe(true);
    expect(tt.endAt).toBe(start + tt.rounds * 12 * 60_000);
  });

  it('グループ専用台には担当グループの試合だけが入る', () => {
    const { matches } = groupMatches();
    // b1=g0専用, b2=g1専用, b3/b4=共用
    const boards: TimetableBoard[] = [
      { id: 'b1', groupIds: ['g0'] },
      { id: 'b2', groupIds: ['g1'] },
      { id: 'b3', groupIds: null },
      { id: 'b4', groupIds: null },
    ];
    const tt = buildTimetable(matches, boards, { startAt: 0, minutesPerMatch: 12 });
    const byId = new Map(matches.map((m) => [m.id, m]));
    for (const s of tt.slots) {
      const m = byId.get(s.matchId);
      if (s.boardId === 'b1') expect(m?.groupId).toBe('g0');
      if (s.boardId === 'b2') expect(m?.groupId).toBe('g1');
    }
    expect(tt.slots).toHaveLength(56);
  });

  it('同じ入力なら同じ進行表（決定的）', () => {
    const { matches } = groupMatches();
    const a = buildTimetable(matches, sharedBoards(4), { startAt: 0, minutesPerMatch: 12 });
    const b = buildTimetable(matches, sharedBoards(4), { startAt: 0, minutesPerMatch: 12 });
    expect(a).toEqual(b);
  });

  it('試合が0件なら空', () => {
    const tt = buildTimetable([], sharedBoards(4), { startAt: 100, minutesPerMatch: 12 });
    expect(tt).toEqual({ slots: [], rounds: 0, endAt: 100 });
  });
});
