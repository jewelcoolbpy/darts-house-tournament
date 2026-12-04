import { describe, expect, it } from 'vitest';

import type { BoardRef, ScheduledMatch } from '../types';
import { nextMatch } from './nextMatch';

const sharedBoard: BoardRef = { id: 'b1', groupIds: null };

function match(
  seqNo: number,
  teamA: string | null,
  teamB: string | null,
  overrides: Partial<ScheduledMatch> = {},
): ScheduledMatch {
  return {
    id: `m${seqNo}`,
    seqNo,
    status: 'pending',
    teamA,
    teamB,
    groupId: 'gA',
    completedAt: null,
    ...overrides,
  };
}

const noRest = { now: 0, restMinutes: 0 };

describe('nextMatch（設計書 9.4）', () => {
  it('通し番号順に、最初の呼び出せる試合を返す', () => {
    const matches = [match(1, 'A', 'B'), match(2, 'C', 'D')];
    expect(nextMatch(matches, sharedBoard, noRest)?.id).toBe('m1');
  });

  it('両チームの一方が試合中なら、その試合を飛ばして次の候補を返す', () => {
    const matches = [
      match(1, 'A', 'B', { status: 'in_progress' }),
      match(2, 'A', 'C'),
      match(3, 'D', 'E'),
    ];
    expect(nextMatch(matches, sharedBoard, noRest)?.id).toBe('m3');
  });

  it('呼出中のチームを含む試合も飛ばす', () => {
    const matches = [match(1, 'A', 'B', { status: 'called' }), match(2, 'B', 'C'), match(3, 'D', 'E')];
    expect(nextMatch(matches, sharedBoard, noRest)?.id).toBe('m3');
  });

  it('グループ専用ボードは担当グループの試合だけを返す', () => {
    const board: BoardRef = { id: 'b2', groupIds: ['gB'] };
    const matches = [
      match(1, 'A', 'B', { groupId: 'gA' }),
      match(2, 'C', 'D', { groupId: 'gB' }),
    ];
    expect(nextMatch(matches, board, noRest)?.id).toBe('m2');
  });

  it('決勝の試合は両方の枠が決まっていないと呼べない', () => {
    const matches = [
      match(1, 'A', null, { groupId: null }),
      match(2, 'B', 'C', { groupId: null }),
    ];
    expect(nextMatch(matches, sharedBoard, noRest)?.id).toBe('m2');
  });

  it('連戦回避がONなら、直前に試合を終えたチームを含む試合は後回しにする', () => {
    const now = 10 * 60 * 1000;
    const matches = [
      match(1, 'A', 'B', { status: 'completed', completedAt: now - 60 * 1000 }),
      match(2, 'A', 'C'),
      match(3, 'D', 'E'),
    ];
    expect(nextMatch(matches, sharedBoard, { now, restMinutes: 3 })?.id).toBe('m3');
  });

  it('連戦回避で後回しにした試合しか無ければ、それを返す（9.4 の但し書き）', () => {
    const now = 10 * 60 * 1000;
    const matches = [
      match(1, 'A', 'B', { status: 'completed', completedAt: now - 60 * 1000 }),
      match(2, 'A', 'C'),
    ];
    expect(nextMatch(matches, sharedBoard, { now, restMinutes: 3 })?.id).toBe('m2');
  });

  it('休憩時間を過ぎていれば通常の候補として扱う', () => {
    const now = 10 * 60 * 1000;
    const matches = [
      match(1, 'A', 'B', { status: 'completed', completedAt: now - 5 * 60 * 1000 }),
      match(2, 'A', 'C'),
      match(3, 'D', 'E'),
    ];
    expect(nextMatch(matches, sharedBoard, { now, restMinutes: 3 })?.id).toBe('m2');
  });

  it('候補がなければ null', () => {
    const matches = [match(1, 'A', 'B', { status: 'completed' })];
    expect(nextMatch(matches, sharedBoard, noRest)).toBeNull();
  });

  it('呼出中でもチームが未確定の試合は他の試合を妨げない', () => {
    const matches = [
      match(1, null, null, { status: 'called', groupId: null }),
      match(2, 'A', 'B'),
    ];
    expect(nextMatch(matches, sharedBoard, noRest)?.id).toBe('m2');
  });

  it('連戦判定には各チームの最後の終了時刻を使う', () => {
    const now = 10 * 60 * 1000;
    const matches = [
      // 古い試合があとに並んでいても、新しい終了時刻で判定する
      match(1, 'A', 'B', { status: 'completed', completedAt: now - 60 * 1000 }),
      match(2, 'A', 'C', { status: 'completed', completedAt: now - 9 * 60 * 1000 }),
      match(3, 'A', 'D'),
      match(4, 'E', 'F'),
    ];
    expect(nextMatch(matches, sharedBoard, { now, restMinutes: 3 })?.id).toBe('m4');
  });

  it('終了時刻が記録されていない完了試合は連戦判定に使わない', () => {
    const matches = [
      match(1, 'A', 'B', { status: 'completed' }),
      match(2, 'A', 'C'),
    ];
    expect(nextMatch(matches, sharedBoard, { now: 1_000, restMinutes: 3 })?.id).toBe('m2');
  });

  it('待機中以外の状態は候補にしない', () => {
    const matches = [
      match(1, 'A', 'B', { status: 'cancelled' }),
      match(2, 'C', 'D', { status: 'walkover' }),
    ];
    expect(nextMatch(matches, sharedBoard, noRest)).toBeNull();
  });
});
