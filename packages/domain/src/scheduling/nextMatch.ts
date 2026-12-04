import type { BoardRef, NextMatchOptions, ScheduledMatch, TeamId } from '../types';

const BUSY_STATUSES: ReadonlySet<string> = new Set(['called', 'in_progress']);

/**
 * 空いたボードに次に呼ぶ試合を選ぶ（設計書 9.4）。
 *
 * 待機中（pending）の試合を通し番号順に見て、次の条件を全て満たす最初の試合を返す。
 *   1. 両チームとも、他の試合で「呼出中」「試合中」になっていない
 *   2. グループ専用ボードなら、そのボードの担当グループの試合である
 *   3. 連戦回避がONなら、直前に試合を終えたチームを含む試合は後回し
 *      （ただし他に候補がなければ選ぶ）
 *   4. トーナメントの試合は、両方の枠のチームが決まっている
 */
export function nextMatch(
  matches: readonly ScheduledMatch[],
  board: BoardRef,
  options: NextMatchOptions,
): ScheduledMatch | null {
  const busy = new Set<TeamId>();
  const lastCompletedAt = new Map<TeamId, number>();

  for (const match of matches) {
    if (BUSY_STATUSES.has(match.status)) {
      if (match.teamA) busy.add(match.teamA);
      if (match.teamB) busy.add(match.teamB);
    }
    if (match.status === 'completed' && typeof match.completedAt === 'number') {
      for (const teamId of [match.teamA, match.teamB]) {
        if (!teamId) continue;
        const known = lastCompletedAt.get(teamId);
        if (known === undefined || match.completedAt > known) {
          lastCompletedAt.set(teamId, match.completedAt);
        }
      }
    }
  }

  const restMs = Math.max(options.restMinutes, 0) * 60_000;
  const queue = [...matches].sort((a, b) => a.seqNo - b.seqNo);

  // 連戦回避だけが理由で後回しにした候補は別に覚えておく（9.4 の但し書き）
  let deferred: ScheduledMatch | null = null;

  for (const match of queue) {
    if (match.status !== 'pending') continue;

    const { teamA, teamB } = match;
    if (!teamA || !teamB) continue;
    if (busy.has(teamA) || busy.has(teamB)) continue;

    if (board.groupIds !== null) {
      if (match.groupId === null || !board.groupIds.includes(match.groupId)) continue;
    }

    if (restMs > 0 && isResting(teamA, teamB, lastCompletedAt, options.now, restMs)) {
      deferred ??= match;
      continue;
    }

    return match;
  }

  return deferred;
}

function isResting(
  teamA: TeamId,
  teamB: TeamId,
  lastCompletedAt: ReadonlyMap<TeamId, number>,
  now: number,
  restMs: number,
): boolean {
  for (const teamId of [teamA, teamB]) {
    const finishedAt = lastCompletedAt.get(teamId);
    if (finishedAt === undefined) continue;
    if (now - finishedAt <= restMs) return true;
  }
  return false;
}
