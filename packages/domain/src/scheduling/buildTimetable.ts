import { assert, DomainError } from '../errors';
import { at } from '../internal/at';
import type { Rng } from '../rng';
import { shuffle } from '../rng';
import type {
  BoardId,
  BuildTimetableOptions,
  TeamId,
  Timetable,
  TimetableBoard,
  TimetableMatch,
  TimetableSlot,
} from '../types';

/**
 * 進行表（タイムテーブル）を作る（設計書 9.2b）。
 *
 * 試合を「巡（round）」に詰める。1巡は最大で台数分の試合で、同じチームは同じ巡に2回出ない。
 * グループ専用台にはそのグループの試合だけを入れる。2巡続けて試合をするチームを最小化する
 * （決定的なヒューリスティック。最小である保証はしない）。各試合に巡・台・予定開始時刻を割り当てる。
 *
 * @param rng 席やボードの初期シャッフルに使う（省略可。省略時は入力順）
 */
export function buildTimetable(
  matches: readonly TimetableMatch[],
  boards: readonly TimetableBoard[],
  options: BuildTimetableOptions,
  rng?: Rng,
): Timetable {
  assert(boards.length >= 1, 'invalid_argument', { field: 'boards', value: boards.length });
  assert(
    Number.isFinite(options.minutesPerMatch) && options.minutesPerMatch > 0,
    'invalid_argument',
    { field: 'minutesPerMatch', value: options.minutesPerMatch },
  );

  if (matches.length === 0) {
    return { slots: [], rounds: 0, endAt: options.startAt };
  }

  const orderedBoards = rng ? shuffle(boards, rng) : [...boards];
  const unplaced = rng ? shuffle(matches, rng) : [...matches];

  // 各チームの残り試合数（多いチームを優先して消化ペースを揃える）
  const remaining = new Map<TeamId, number>();
  for (const m of matches) {
    remaining.set(m.teamA, (remaining.get(m.teamA) ?? 0) + 1);
    remaining.set(m.teamB, (remaining.get(m.teamB) ?? 0) + 1);
  }

  const slots: TimetableSlot[] = [];
  let prevRoundTeams = new Set<TeamId>();
  let round = 0;

  while (unplaced.length > 0) {
    round += 1;
    const usedTeams = new Set<TeamId>();
    const usedBoards = new Set<BoardId>();
    const roundTeams = new Set<TeamId>();
    const plannedStartAt = options.startAt + (round - 1) * options.minutesPerMatch * 60_000;

    // 2巡連続を避けるため、前巡に出たチームを含む試合は後回しにする二段選択
    const placeOne = (allowBackToBack: boolean): boolean => {
      let bestIndex = -1;
      let bestScore = -1;
      let bestBoard: BoardId | null = null;
      for (let i = 0; i < unplaced.length; i++) {
        const m = at(unplaced, i);
        if (usedTeams.has(m.teamA) || usedTeams.has(m.teamB)) continue;
        if (!allowBackToBack && (prevRoundTeams.has(m.teamA) || prevRoundTeams.has(m.teamB))) {
          continue;
        }
        const boardId = pickBoard(orderedBoards, usedBoards, m.groupId);
        if (boardId === null) continue;
        // 残り試合数が多いチームを含む試合を優先（消化ペースを揃える）
        const score = (remaining.get(m.teamA) ?? 0) + (remaining.get(m.teamB) ?? 0);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = i;
          bestBoard = boardId;
        }
      }
      if (bestIndex < 0 || bestBoard === null) return false;
      const m = unplaced.splice(bestIndex, 1)[0];
      if (!m) return false;
      usedTeams.add(m.teamA);
      usedTeams.add(m.teamB);
      roundTeams.add(m.teamA);
      roundTeams.add(m.teamB);
      usedBoards.add(bestBoard);
      remaining.set(m.teamA, (remaining.get(m.teamA) ?? 1) - 1);
      remaining.set(m.teamB, (remaining.get(m.teamB) ?? 1) - 1);
      slots.push({ matchId: m.id, round, boardId: bestBoard, plannedStartAt });
      return true;
    };

    // まず連戦回避を守って台を埋める。埋まらなければ連戦を許して埋める
    let placedInRound = 0;
    while (usedBoards.size < orderedBoards.length) {
      if (placeOne(false)) {
        placedInRound++;
        continue;
      }
      if (placeOne(true)) {
        placedInRound++;
        continue;
      }
      break;
    }

    if (placedInRound === 0) {
      // どの試合も置けない（理論上、制約の矛盾）。無限ループを避けて打ち切る
      throw new DomainError('invalid_argument', { reason: 'timetable_stuck', round });
    }
    prevRoundTeams = roundTeams;
  }

  return {
    slots,
    rounds: round,
    endAt: options.startAt + round * options.minutesPerMatch * 60_000,
  };
}

/** その試合に使える台を1つ選ぶ。専用台はその担当グループの試合のみ。共用台は何でも可 */
function pickBoard(
  boards: readonly TimetableBoard[],
  used: ReadonlySet<BoardId>,
  groupId: string | null,
): BoardId | null {
  // 専用台を優先（担当グループの試合）、次に共用台
  for (const dedicated of [true, false]) {
    for (const b of boards) {
      if (used.has(b.id)) continue;
      if (b.groupIds === null) {
        if (!dedicated) return b.id; // 共用台は2周目で
        continue;
      }
      // 専用台：担当グループの試合だけ
      if (dedicated && groupId !== null && b.groupIds.includes(groupId)) return b.id;
    }
  }
  return null;
}
