/**
 * ドメイン層（純粋関数のみ）の公開API。
 *
 * React / Next / Supabase は import しない（設計書 11.2、CLAUDE.md）。
 * 乱数は必ず引数で受け取った Rng を使う（Math.random 禁止）。
 */

export * from './types';
export { DomainError, type DomainErrorCode } from './errors';
export { createRng, shuffle, type Rng } from './rng';

export { assignGroups } from './grouping/assignGroups';
export { buildPairs, roundRobinPlan, type BuildPairsOptions } from './roundRobin/buildPairs';
export { buildRounds, countBackToBack, type BuildRoundsOptions } from './roundRobin/buildRounds';
export { computeStandings } from './standings/computeStandings';
export { seedBracket, meetingRound, standardBracketOrder } from './bracket/seedBracket';
export { buildBracket, type BuildBracketOptions } from './bracket/buildBracket';
export { layoutBracket } from './bracket/layoutBracket';
export { nextMatch } from './scheduling/nextMatch';
export { buildTimetable } from './scheduling/buildTimetable';
export { validateScore } from './matchFormat/validateScore';
