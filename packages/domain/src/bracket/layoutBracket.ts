import { DomainError } from '../errors';
import type {
  BracketBox,
  BracketLayout,
  BracketLayoutMatch,
  BracketLayoutOptions,
  BracketLine,
  BracketPoint,
  BracketRoundColumn,
  BracketSide,
} from '../types';

const CHAMPION_KEY = '__champion__';

interface Placed {
  readonly m: BracketLayoutMatch;
  x: number;
  y: number;
  side: BracketSide;
}

/**
 * トーナメント表の枠の座標と線の経路を計算する純粋関数（設計書 10.4 / P-05）。
 *
 * 入力は各試合の round・posInRound・nextMatchKey・nextSlot・decided だけ。
 * 出力は枠の座標と、勝ち上がりの折れ線（横型＝左→右、左右対称＝中央収束の2種）。
 * 3位決定戦は本体のレイアウトから除外する（UI 側で下に別掲）。
 *
 * 座標系は左上原点・右下方向が正。線は「枠の中央から出て、次の試合の
 * 該当スロット（a=上段・b=下段）の行の高さへ入る」よう引く。
 */
export function layoutBracket(
  matches: readonly BracketLayoutMatch[],
  options: BracketLayoutOptions,
): BracketLayout {
  const { boxW, boxH, colGap, rowGap } = options;
  const main = matches.filter((m) => !m.isThirdPlace);
  if (main.length === 0) {
    return { boxes: [], lines: [], champion: null, roundColumns: [], width: 0, height: 0 };
  }

  const byKey = new Map<string, BracketLayoutMatch>();
  for (const m of main) byKey.set(m.key, m);

  const totalRounds = Math.max(...main.map((m) => m.roundNo));
  const finalMatch = main.find((m) => m.roundNo === totalRounds);
  if (!finalMatch) {
    throw new DomainError('bracket_validation_failed', { reason: 'no_final' });
  }

  // 親（nextMatchKey の先）→ その feeder 試合の一覧
  const feedersOf = new Map<string, BracketLayoutMatch[]>();
  for (const m of main) {
    if (m.nextMatchKey === null) continue;
    const list = feedersOf.get(m.nextMatchKey) ?? [];
    list.push(m);
    feedersOf.set(m.nextMatchKey, list);
  }

  const cell = boxH + rowGap; // 1回戦の縦ピッチ
  const colPitch = boxW + colGap;

  const placed =
    options.orientation === 'symmetric'
      ? placeSymmetric(main, byKey, finalMatch, feedersOf, totalRounds, { boxW, boxH, cell, colPitch })
      : placeHorizontal(main, feedersOf, totalRounds, { boxW, boxH, cell, colPitch });

  const placedByKey = new Map(placed.map((p) => [p.m.key, p]));

  const boxes: BracketBox[] = placed.map((p) => ({
    key: p.m.key,
    x: p.x,
    y: p.y,
    w: boxW,
    h: boxH,
    roundNo: p.m.roundNo,
    side: p.side,
  }));

  // 優勝枠
  const finalPlaced = placedByKey.get(finalMatch.key)!;
  const champion: BracketBox =
    options.orientation === 'symmetric'
      ? {
          key: CHAMPION_KEY,
          x: finalPlaced.x,
          y: finalPlaced.y + boxH + rowGap,
          w: boxW,
          h: boxH,
          roundNo: totalRounds + 1,
          side: 'center',
        }
      : {
          key: CHAMPION_KEY,
          x: finalPlaced.x + colPitch,
          y: finalPlaced.y,
          w: boxW,
          h: boxH,
          roundNo: totalRounds + 1,
          side: 'center',
        };

  // 線
  const lines: BracketLine[] = [];
  for (const p of placed) {
    if (p.m.nextMatchKey === null) continue;
    const to = placedByKey.get(p.m.nextMatchKey);
    if (!to) continue;
    lines.push({
      fromKey: p.m.key,
      toKey: p.m.nextMatchKey,
      points: connector(p, to, p.m.nextSlot, { boxW, boxH }),
      accent: p.m.decided,
    });
  }
  // 決勝 → 優勝
  lines.push({
    fromKey: finalMatch.key,
    toKey: CHAMPION_KEY,
    points: championConnector(finalPlaced, champion, options.orientation, { boxW, boxH }),
    accent: finalMatch.decided,
  });

  // ラウンド列の X（見出し用）
  const colByRound = new Map<number, number>();
  for (const p of placed) {
    if (p.side === 'right') continue; // 左側と中央の X を見出しに使う
    if (!colByRound.has(p.m.roundNo)) colByRound.set(p.m.roundNo, p.x);
  }
  const roundColumns: BracketRoundColumn[] = [...colByRound.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([roundNo, x]) => ({ roundNo, x, centerX: x + boxW / 2 }));

  const allBoxes = [...boxes, champion];
  const width = Math.max(...allBoxes.map((b) => b.x + b.w));
  const height = Math.max(...allBoxes.map((b) => b.y + b.h));

  return { boxes, lines, champion, roundColumns, width, height };
}

interface Geo {
  readonly boxW: number;
  readonly boxH: number;
  readonly cell: number;
  readonly colPitch: number;
}

/** 横型：ラウンド=列（左→右）、Y は feeder の中点 */
function placeHorizontal(
  main: readonly BracketLayoutMatch[],
  feedersOf: Map<string, BracketLayoutMatch[]>,
  totalRounds: number,
  geo: Geo,
): Placed[] {
  const y = computeY(main, feedersOf, totalRounds, geo, (m) => m.roundNo === 1);
  return main.map((m) => ({
    m,
    x: (m.roundNo - 1) * geo.colPitch,
    y: y.get(m.key)!,
    side: 'center' as BracketSide,
  }));
}

/** 左右対称：左半分は左→中央、右半分は右→中央、決勝は中央 */
function placeSymmetric(
  main: readonly BracketLayoutMatch[],
  byKey: Map<string, BracketLayoutMatch>,
  finalMatch: BracketLayoutMatch,
  feedersOf: Map<string, BracketLayoutMatch[]>,
  totalRounds: number,
  geo: Geo,
): Placed[] {
  // 各試合の side を決める：決勝へ入るときの nextSlot（a=左 / b=右）。決勝は中央。
  const sideOf = new Map<string, BracketSide>();
  sideOf.set(finalMatch.key, 'center');
  for (const m of main) {
    if (m.key === finalMatch.key) continue;
    sideOf.set(m.key, traceSide(m, byKey, finalMatch.key));
  }

  const leftOnly = main.filter((m) => sideOf.get(m.key) === 'left');
  const rightOnly = main.filter((m) => sideOf.get(m.key) === 'right');

  // 1回戦の積み位置を side ごとに 0 始まりで割り振るための index
  const leftY = computeY(leftOnly, feedersOf, totalRounds - 1, geo, (m) => m.roundNo === 1, leftOnly);
  const rightY = computeY(rightOnly, feedersOf, totalRounds - 1, geo, (m) => m.roundNo === 1, rightOnly);

  const centerColumn = totalRounds - 1; // 0 始まりの列index（左 R-1 列の次）
  const totalColumns = 2 * totalRounds - 1;

  const placed: Placed[] = [];
  for (const m of leftOnly) {
    placed.push({ m, x: (m.roundNo - 1) * geo.colPitch, y: leftY.get(m.key)!, side: 'left' });
  }
  for (const m of rightOnly) {
    const col = totalColumns - 1 - (m.roundNo - 1);
    placed.push({ m, x: col * geo.colPitch, y: rightY.get(m.key)!, side: 'right' });
  }
  // 決勝：両準決勝の中点
  const semiFeeders = feedersOf.get(finalMatch.key) ?? [];
  const semiYs = semiFeeders
    .map((f) => (leftY.get(f.key) ?? rightY.get(f.key)))
    .filter((v): v is number => v !== undefined);
  const finalY = semiYs.length ? semiYs.reduce((a, b) => a + b, 0) / semiYs.length : 0;
  placed.push({ m: finalMatch, x: centerColumn * geo.colPitch, y: finalY, side: 'center' });

  return placed;
}

/** 決勝へ到達するときに通る nextSlot で左右を決める */
function traceSide(
  start: BracketLayoutMatch,
  byKey: Map<string, BracketLayoutMatch>,
  finalKey: string,
): BracketSide {
  let cur: BracketLayoutMatch | undefined = start;
  const guard = new Set<string>();
  while (cur && cur.nextMatchKey !== null) {
    if (guard.has(cur.key)) break;
    guard.add(cur.key);
    if (cur.nextMatchKey === finalKey) {
      return cur.nextSlot === 'b' ? 'right' : 'left';
    }
    cur = byKey.get(cur.nextMatchKey);
  }
  return 'left';
}

/**
 * Y 座標を feeder の中点で決める。
 * 1回戦（isFirst）は posInRound 順に 0,1,2… の index で cell ピッチに積む。
 * group を渡した場合はその集合内の posInRound 順で index を振る（左右分割用）。
 */
function computeY(
  matches: readonly BracketLayoutMatch[],
  feedersOf: Map<string, BracketLayoutMatch[]>,
  maxRound: number,
  geo: Geo,
  isFirst: (m: BracketLayoutMatch) => boolean,
  group?: readonly BracketLayoutMatch[],
): Map<string, number> {
  const y = new Map<string, number>();
  const inScope = new Set((group ?? matches).map((m) => m.key));

  const firsts = matches.filter(isFirst).slice().sort((a, b) => a.posInRound - b.posInRound);
  firsts.forEach((m, index) => y.set(m.key, index * geo.cell));

  for (let round = 2; round <= maxRound; round++) {
    const inRound = matches
      .filter((m) => m.roundNo === round)
      .sort((a, b) => a.posInRound - b.posInRound);
    for (const m of inRound) {
      const feeders = (feedersOf.get(m.key) ?? []).filter((f) => inScope.has(f.key));
      const ys = feeders.map((f) => y.get(f.key)).filter((v): v is number => v !== undefined);
      y.set(m.key, ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0);
    }
  }
  return y;
}

/** feeder → 親 の折れ線（該当スロットの行へ入る） */
function connector(
  from: Placed,
  to: Placed,
  slot: 'a' | 'b' | null,
  geo: { boxW: number; boxH: number },
): BracketPoint[] {
  const fromCenterY = from.y + geo.boxH / 2;
  const slotY = to.y + (slot === 'b' ? geo.boxH * 0.75 : geo.boxH * 0.25);

  if (from.side === 'right') {
    // 右側：自分の左端から出て、親の右端へ
    const fromX = from.x;
    const toX = to.x + geo.boxW;
    const midX = (fromX + toX) / 2;
    return [
      { x: fromX, y: fromCenterY },
      { x: midX, y: fromCenterY },
      { x: midX, y: slotY },
      { x: toX, y: slotY },
    ];
  }
  // 左側・横型：自分の右端から出て、親の左端へ
  const fromX = from.x + geo.boxW;
  const toX = to.x;
  const midX = (fromX + toX) / 2;
  return [
    { x: fromX, y: fromCenterY },
    { x: midX, y: fromCenterY },
    { x: midX, y: slotY },
    { x: toX, y: slotY },
  ];
}

function championConnector(
  finalBox: Placed,
  champion: BracketBox,
  orientation: BracketLayoutOptions['orientation'],
  geo: { boxW: number; boxH: number },
): BracketPoint[] {
  if (orientation === 'symmetric') {
    // 決勝の下中央 → 優勝の上中央
    const cx = finalBox.x + geo.boxW / 2;
    return [
      { x: cx, y: finalBox.y + geo.boxH },
      { x: cx, y: champion.y },
    ];
  }
  // 横型：決勝の右中央 → 優勝の左中央
  const cy = finalBox.y + geo.boxH / 2;
  return [
    { x: finalBox.x + geo.boxW, y: cy },
    { x: champion.x, y: champion.y + geo.boxH / 2 },
  ];
}
