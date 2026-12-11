/**
 * ドメイン層の型（設計書 12.4 を基礎にし、6〜9章のアルゴリズムが必要とする型を追加）。
 */

export type TeamId = string;
export type GroupId = string;
export type BoardId = string;

// ---------------------------------------------------------------- 試合形式

export type MatchFormat =
  | { type: 'first_to'; legs: number } // 例: 2LEG先取
  | { type: 'fixed'; legs: number }; // 例: 全3LEG実施（legs は必ず奇数＝引き分けなし）

export type MatchStatus =
  | 'pending'
  | 'called'
  | 'in_progress'
  | 'completed'
  | 'walkover'
  | 'cancelled';

// ---------------------------------------------------------------- 順位決定項目

/** 大会設定に保存できる項目（設計書 12.4）。manual は末尾に暗黙で付くため含めない */
export type CriterionKey =
  | 'wins'
  | 'losses'
  | 'legsWon'
  | 'legsLost'
  | 'headToHead'
  | 'legDiff'
  | 'winRate'
  | 'legRate'
  | 'stats';

/**
 * 実際の比較で使う項目。
 * lossRate は設計書 7.2 の自動置換（losses → 負け率）専用で、設定画面には出さない。
 */
export type EffectiveCriterionKey = CriterionKey | 'lossRate';

/** 順位が決まった理由。null は未決着（同率） */
export type DecidedBy = EffectiveCriterionKey | 'manual' | null;

export type Direction = 'higher' | 'lower';

export interface Criterion {
  readonly key: CriterionKey;
  readonly direction: Direction;
}

export interface EffectiveCriterion {
  readonly key: EffectiveCriterionKey;
  readonly direction: Direction;
}

/** 設計書 7.2「既定の並び」1〜5。16.1 で確定した順序 */
export const DEFAULT_TIEBREAKERS: readonly CriterionKey[] = [
  'wins',
  'losses',
  'legsWon',
  'legsLost',
  'headToHead',
];

/** 設計書 7.2「比較」列。どちらが上かは項目ごとに決まっている */
export const DEFAULT_DIRECTION: Readonly<Record<EffectiveCriterionKey, Direction>> = {
  wins: 'higher',
  losses: 'lower',
  legsWon: 'higher',
  legsLost: 'lower',
  headToHead: 'higher',
  legDiff: 'higher',
  winRate: 'higher',
  legRate: 'higher',
  stats: 'higher',
  lossRate: 'lower',
};

/** 設定JSON（12.4 の tiebreakers）はキーだけを保存するため、既定の比較方向を補って Criterion にする */
export function toCriteria(keys: readonly CriterionKey[]): Criterion[] {
  return keys.map((key) => ({ key, direction: DEFAULT_DIRECTION[key] }));
}

// ---------------------------------------------------------------- 設定JSON（12.4）

/** stages.config（予選） */
export interface RoundRobinConfig {
  readonly groupCount: number;
  readonly capacity: number;
  /** groups.matches_per_team の既定値 */
  readonly matchesPerTeam: number;
  readonly distribution: 'even' | 'fill';
  readonly assignMethod: 'random' | 'snake' | 'entry_order';
  readonly seed: number;
  /** 末尾に manual が暗黙で付く */
  readonly tiebreakers: readonly CriterionKey[];
  readonly allowIncompleteHeadToHead: boolean;
  /** 各組の進出数 M */
  readonly advancePerGroup: number;
  /** ワイルドカード数 W */
  readonly wildcards: number;
}

/** stages.config（決勝） */
export interface KnockoutConfig {
  readonly seeding: 'standard' | 'cross' | 'lottery' | 'manual';
  readonly thirdPlace: boolean;
  /** ラウンド別の試合形式 */
  readonly roundFormats?: Readonly<Record<number, MatchFormat>>;
}

/** tournaments.settings */
export interface TournamentSettings {
  /** F-806 */
  readonly withdrawalPolicy: 'walkover_loss' | 'void';
  /** F-802 */
  readonly autoCall: boolean;
  /** 呼び出し＝試合中にする */
  readonly callMeansStart: boolean;
  /** 連戦回避（0で無効） */
  readonly restMinutes: number;
  /** 来場済のみで組み合わせ */
  readonly checkedInOnly: boolean;
}

// ---------------------------------------------------------------- 試合結果と順位

export interface MatchResult {
  readonly teamA: TeamId;
  readonly teamB: TeamId;
  readonly legsA: number | null;
  readonly legsB: number | null;
  readonly status: MatchStatus;
  /** 不戦勝など LEG で判定できない試合の勝者。指定があれば LEG 比較より優先する */
  readonly winnerTeamId?: TeamId | null;
}

/** 設計書 7.1 の集計値 */
export interface TeamStats {
  readonly played: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly legsWon: number;
  readonly legsLost: number;
  readonly legDiff: number;
  readonly winRate: number;
  readonly legRate: number;
  readonly remaining: number;
}

export interface StandingRow extends TeamStats {
  readonly rank: number;
  readonly teamId: TeamId;
  readonly decidedBy: DecidedBy;
  /** 他のチームと同順位（未決着）か */
  readonly tied: boolean;
  /** 予定試合数が不揃いで率に自動置換したか（設計書 7.2。順位表の注記に使う） */
  readonly rateSubstituted: boolean;
}

export interface RankOverride {
  readonly orderedTeamIds: readonly TeamId[];
  readonly method: 'lottery' | 'manual' | 'playoff';
}

export interface StandingsOptions {
  /** 設計書 7.3：不完全なミニリーグでもミニリーグ内の勝率で比べる */
  readonly allowIncompleteHeadToHead?: boolean;
}

// ---------------------------------------------------------------- グループ分け

export interface TeamEntry {
  readonly id: TeamId;
  readonly entryNo: number;
  /** スネーク分けに使う。未設定は最弱として扱う */
  readonly rating?: number | null;
}

export interface GroupingConfig {
  readonly groupCount: number;
  readonly capacity: number;
  readonly distribution: 'even' | 'fill';
  readonly assignMethod: 'random' | 'snake' | 'entry_order';
}

export interface GroupAssignment {
  readonly index: number;
  /** 配列の順番がロビン表の席順（group_teams.seat） */
  readonly teamIds: readonly TeamId[];
}

// ---------------------------------------------------------------- ロビン

/** 席番号（0..n-1）のペア */
export type Pair = readonly [number, number];

export interface RoundRobinPlan {
  readonly n: number;
  readonly requestedK: number;
  /** 実際に使う試合数（n-1 を超える指定は丸める。設計書 6.1） */
  readonly k: number;
  readonly clamped: boolean;
  readonly totalMatches: number;
  readonly crossesPerRow: number;
  /** 試合数が k−1 になるチーム数（設計書 6.2。0 または 1） */
  readonly unevenTeamCount: number;
}

// ---------------------------------------------------------------- 決勝トーナメント

export interface GroupStanding {
  readonly groupId: GroupId;
  readonly name: string;
  /** computeStandings の結果（rank 昇順） */
  readonly rows: readonly StandingRow[];
}

export interface SeedConfig {
  /** 各組の進出数 M */
  readonly advancePerGroup: number;
  /** ワイルドカード数 W */
  readonly wildcards: number;
  readonly seeding: 'standard' | 'cross' | 'lottery' | 'manual';
}

export interface SeedEntry {
  /** 1 始まり */
  readonly seedNo: number;
  readonly teamId: TeamId;
  readonly groupId: GroupId;
  readonly groupRank: number;
  /** 1=各組1位帯、2=2位帯 … ワイルドカードは最後の帯 */
  readonly tier: number;
  readonly isWildcard: boolean;
  /** 配置された枠（0 始まり）。手動方式では null */
  readonly slot: number | null;
}

export interface BracketSeeding {
  /** トーナメント枠 S（2のべき乗） */
  readonly size: number;
  /** 長さ S。null は BYE（空き枠） */
  readonly slots: readonly (TeamId | null)[];
  readonly seeds: readonly SeedEntry[];
  /** BYE（不戦勝）で2回戦から始まるチーム */
  readonly byeTeamIds: readonly TeamId[];
}

export type RoundKind = 'final' | 'third_place' | 'semi_final' | 'quarter_final' | 'round';

/** ラウンド名は文言を持たずに返す（文言は apps/web/lib/messages.ts。設計書 8.5） */
export interface RoundDescriptor {
  readonly kind: RoundKind;
  readonly roundNo: number;
}

export interface BracketMatch {
  /** DB発行前の合成キー（例 'r1p0' / 'third'） */
  readonly key: string;
  readonly roundNo: number;
  /** ラウンド内の位置（matches.bracket_pos） */
  readonly posInRound: number;
  readonly round: RoundDescriptor;
  readonly teamA: TeamId | null;
  readonly teamB: TeamId | null;
  readonly nextMatchKey: string | null;
  readonly nextSlot: 'a' | 'b' | null;
  readonly loserNextMatchKey: string | null;
  readonly loserNextSlot: 'a' | 'b' | null;
  readonly isBye: boolean;
  readonly isThirdPlace: boolean;
  readonly status: MatchStatus;
  readonly winnerTeamId: TeamId | null;
}

// ---------------------------------------------------------------- トーナメント表のレイアウト

/** レイアウト計算の入力（構造だけ。表示文字は UI 側） */
export interface BracketLayoutMatch {
  readonly key: string;
  readonly roundNo: number;
  readonly posInRound: number;
  readonly nextMatchKey: string | null;
  readonly nextSlot: 'a' | 'b' | null;
  readonly isThirdPlace: boolean;
  /** 勝者が次の枠へ進んだか（勝ち上がり線をアクセントにするか） */
  readonly decided: boolean;
  /** どちらのスロットが勝者か（線の色分け用）。未決なら null */
  readonly winnerSlot: 'a' | 'b' | null;
}

export type BracketOrientation = 'horizontal' | 'symmetric';

export interface BracketLayoutOptions {
  readonly orientation: BracketOrientation;
  /** 出場者ピルの幅・高さ */
  readonly pillW: number;
  readonly pillH: number;
  /** 列（ラウンド）の間隔 */
  readonly colGap: number;
  /** 同じ試合の2ピルの間隔（狭い） */
  readonly inGap: number;
  /** 試合どうしの間隔（広い） */
  readonly outGap: number;
  /**
   * 横型のみ：2回戦以降の列幅を pillW と別に細くする（スマホで1画面に収めるため）。
   * 省略時は全列 pillW（従来どおり）。1回戦だけ pillW、以降は advColW。
   */
  readonly advColW?: number;
}

export type BracketSide = 'left' | 'right' | 'center';

export interface BracketPoint {
  readonly x: number;
  readonly y: number;
}

/** 出場者1人ぶんの枠（カプセル）。1試合につき slot a/b の2つ。 */
export interface BracketPill {
  readonly matchKey: string;
  readonly slot: 'a' | 'b';
  readonly roundNo: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly side: BracketSide;
}

export type BracketSegKind = 'a' | 'b' | 'bar' | 'onward';

export interface BracketConnectorSeg {
  readonly kind: BracketSegKind;
  readonly points: readonly BracketPoint[];
}

/** 1試合ぶんの勝ち上がり線（2ピルを束ねて勝者の枠へ）。 */
export interface BracketConnector {
  readonly matchKey: string;
  readonly decided: boolean;
  readonly winnerSlot: 'a' | 'b' | null;
  /** 決勝→優勝の線か */
  readonly toChampion: boolean;
  readonly segments: readonly BracketConnectorSeg[];
}

export interface BracketChampion {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface BracketLayout {
  readonly pills: readonly BracketPill[];
  readonly connectors: readonly BracketConnector[];
  /** 「優勝」の枠（中央／横型は右端） */
  readonly champion: BracketChampion | null;
  readonly width: number;
  readonly height: number;
}

// ---------------------------------------------------------------- 進行

export interface ScheduledMatch {
  readonly id: string;
  /** 大会通しの試合番号（設計書 9.2） */
  readonly seqNo: number;
  readonly status: MatchStatus;
  readonly teamA: TeamId | null;
  readonly teamB: TeamId | null;
  /** 決勝トーナメントは null */
  readonly groupId: GroupId | null;
  /** 終了時刻（epoch ミリ秒）。連戦回避の判定に使う */
  readonly completedAt?: number | null;
}

export interface BoardRef {
  readonly id: BoardId;
  /** グループ専用ボードの担当グループ。null は共用（設計書 9.3） */
  readonly groupIds: readonly GroupId[] | null;
}

export interface NextMatchOptions {
  /** 現在時刻（epoch ミリ秒） */
  readonly now: number;
  /** 連戦回避の分数（0 で無効。設計書 9.4） */
  readonly restMinutes: number;
}

// ---------------------------------------------------------------- 進行表（タイムテーブル）

export interface TimetableMatch {
  readonly id: string;
  readonly teamA: TeamId;
  readonly teamB: TeamId;
  /** 決勝は null */
  readonly groupId: GroupId | null;
}

export interface TimetableBoard {
  readonly id: BoardId;
  /** グループ専用ボードの担当グループ。null は共用（設計書 9.3） */
  readonly groupIds: readonly GroupId[] | null;
}

export interface BuildTimetableOptions {
  /** 開始時刻（epoch ミリ秒） */
  readonly startAt: number;
  /** 1試合の目安（分） */
  readonly minutesPerMatch: number;
}

export interface TimetableSlot {
  readonly matchId: string;
  /** 1 始まりの巡 */
  readonly round: number;
  readonly boardId: BoardId;
  /** 予定開始時刻（epoch ミリ秒） */
  readonly plannedStartAt: number;
}

export interface Timetable {
  readonly slots: readonly TimetableSlot[];
  /** 巡の数 */
  readonly rounds: number;
  /** 終了見込み時刻（epoch ミリ秒） */
  readonly endAt: number;
}

// ---------------------------------------------------------------- スコア検証

export type ScoreErrorCode =
  | 'not_integer'
  | 'negative'
  | 'no_winner'
  | 'both_reached_target'
  | 'over_target'
  | 'total_mismatch'
  | 'draw_not_allowed';

export type ValidationResult = { readonly ok: true } | { readonly ok: false; readonly code: ScoreErrorCode };
