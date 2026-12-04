import { DomainError } from '../errors';
import type { BracketMatch, BracketSeeding, MatchStatus, RoundDescriptor, TeamId } from '../types';

export interface BuildBracketOptions {
  /** 3位決定戦を作る（準決勝の敗者同士。設計書 8.1 / 8.5） */
  readonly thirdPlace: boolean;
}

interface MutableMatch {
  key: string;
  roundNo: number;
  posInRound: number;
  round: RoundDescriptor;
  teamA: TeamId | null;
  teamB: TeamId | null;
  nextMatchKey: string | null;
  nextSlot: 'a' | 'b' | null;
  loserNextMatchKey: string | null;
  loserNextSlot: 'a' | 'b' | null;
  isBye: boolean;
  isThirdPlace: boolean;
  status: MatchStatus;
  winnerTeamId: TeamId | null;
}

const THIRD_PLACE_KEY = 'third';

/**
 * 決勝トーナメントの全試合を作る（設計書 8.5）。
 *
 * - 各試合に「勝者が進む次の試合と枠」を設定する
 * - BYE の試合は作成と同時に不戦勝（walkover）扱いにし、相手を次のラウンドへ進める
 * - 3位決定戦ありなら、準決勝の敗者の行き先を設定する
 * - 並び順は 1回戦の上の山から下へ、以降ラウンド順（設計書 9.2 の通し番号を振る順）。
 *   3位決定戦は決勝の直前に置く
 */
export function buildBracket(
  seeding: BracketSeeding,
  options: BuildBracketOptions,
): BracketMatch[] {
  const { size, slots } = seeding;
  if (size < 2 || (size & (size - 1)) !== 0) {
    throw new DomainError('invalid_argument', { field: 'size', value: size });
  }
  if (slots.length !== size) {
    throw new DomainError('invalid_argument', { field: 'slots', value: slots.length });
  }

  const totalRounds = Math.log2(size);
  const byRound: MutableMatch[][] = [];

  for (let roundNo = 1; roundNo <= totalRounds; roundNo++) {
    const count = size / 2 ** roundNo;
    const matches: MutableMatch[] = [];
    for (let pos = 0; pos < count; pos++) {
      matches.push({
        key: `r${roundNo}p${pos}`,
        roundNo,
        posInRound: pos,
        round: descriptorFor(roundNo, size),
        teamA: roundNo === 1 ? (slots[pos * 2] ?? null) : null,
        teamB: roundNo === 1 ? (slots[pos * 2 + 1] ?? null) : null,
        nextMatchKey: roundNo === totalRounds ? null : `r${roundNo + 1}p${Math.floor(pos / 2)}`,
        nextSlot: roundNo === totalRounds ? null : pos % 2 === 0 ? 'a' : 'b',
        loserNextMatchKey: null,
        loserNextSlot: null,
        isBye: false,
        isThirdPlace: false,
        status: 'pending',
        winnerTeamId: null,
      });
    }
    byRound.push(matches);
  }

  const firstRound = byRound[0] ?? [];
  const byKey = new Map<string, MutableMatch>();
  for (const matches of byRound) {
    for (const match of matches) byKey.set(match.key, match);
  }

  // BYE：片側が空の1回戦は不戦勝として完了させ、勝者を次の試合へ入れる
  for (const match of firstRound) {
    if (match.teamA !== null && match.teamB !== null) continue;
    if (match.teamA === null && match.teamB === null) {
      // 空きシードは末尾にまとまるため、1回戦で両側が空になることはない
      throw new DomainError('bracket_validation_failed', {
        reason: 'empty_first_round_match',
        key: match.key,
      });
    }
    const winner = match.teamA ?? match.teamB;
    match.isBye = true;
    match.status = 'walkover';
    match.winnerTeamId = winner;

    const next = match.nextMatchKey === null ? null : byKey.get(match.nextMatchKey);
    if (next && match.nextSlot) {
      if (match.nextSlot === 'a') next.teamA = winner;
      else next.teamB = winner;
    }
  }

  // 3位決定戦（準決勝の敗者同士）
  let thirdPlaceMatch: MutableMatch | null = null;
  const semiFinals = byRound[totalRounds - 2] ?? [];
  if (options.thirdPlace && semiFinals.length === 2) {
    thirdPlaceMatch = {
      key: THIRD_PLACE_KEY,
      roundNo: totalRounds,
      posInRound: 1,
      round: { kind: 'third_place', roundNo: totalRounds },
      teamA: null,
      teamB: null,
      nextMatchKey: null,
      nextSlot: null,
      loserNextMatchKey: null,
      loserNextSlot: null,
      isBye: false,
      isThirdPlace: true,
      status: 'pending',
      winnerTeamId: null,
    };
    semiFinals.forEach((semi, index) => {
      semi.loserNextMatchKey = THIRD_PLACE_KEY;
      semi.loserNextSlot = index === 0 ? 'a' : 'b';
    });
  }

  const ordered: MutableMatch[] = [];
  for (let roundNo = 1; roundNo <= totalRounds; roundNo++) {
    if (roundNo === totalRounds && thirdPlaceMatch) ordered.push(thirdPlaceMatch);
    ordered.push(...(byRound[roundNo - 1] ?? []));
  }

  validate(ordered);
  return ordered.map((match) => ({ ...match }));
}

/** 設計書 8.5：ラウンド名は残りチーム数から決まる */
function descriptorFor(roundNo: number, size: number): RoundDescriptor {
  const teamsInRound = size / 2 ** (roundNo - 1);
  if (teamsInRound === 2) return { kind: 'final', roundNo };
  if (teamsInRound === 4) return { kind: 'semi_final', roundNo };
  if (teamsInRound === 8) return { kind: 'quarter_final', roundNo };
  return { kind: 'round', roundNo };
}

function validate(matches: readonly MutableMatch[]): void {
  const keys = new Set(matches.map((m) => m.key));
  const occupied = new Set<string>();

  for (const match of matches) {
    if (match.nextMatchKey !== null) {
      if (!keys.has(match.nextMatchKey)) {
        throw new DomainError('bracket_validation_failed', {
          reason: 'dangling_next',
          key: match.key,
        });
      }
      const slotKey = `${match.nextMatchKey}:${match.nextSlot ?? ''}`;
      if (occupied.has(slotKey)) {
        throw new DomainError('bracket_validation_failed', {
          reason: 'duplicate_next_slot',
          key: match.key,
        });
      }
      occupied.add(slotKey);
    }
    if (match.loserNextMatchKey !== null && !keys.has(match.loserNextMatchKey)) {
      throw new DomainError('bracket_validation_failed', {
        reason: 'dangling_loser_next',
        key: match.key,
      });
    }
  }
}
