import { DomainError } from '../errors';
import type {
  BracketChampion,
  BracketConnector,
  BracketConnectorSeg,
  BracketLayout,
  BracketLayoutMatch,
  BracketLayoutOptions,
  BracketPill,
  BracketSide,
} from '../types';

const CHAMPION_KEY = '__champion__';

interface XY {
  x: number;
  y: number;
}

/**
 * トーナメント表の「出場者ピル」の座標と勝ち上がり線を計算する純粋関数（設計書 10.4 / P-05）。
 *
 * 1試合＝slot a/b の2ピル。勝者は次のラウンドの1ピルへ上がる（＝展開していくブラケット）。
 * 入力は各試合の round・posInRound・nextSlot・decided・winnerSlot だけ。
 * 出力はピルの座標と、2ピルを束ねて勝者の枠へ向かう折れ線（横型＝左→右、左右対称＝中央収束）。
 * 3位決定戦はレイアウトから除外する（UI 側で下に別掲）。
 */
export function layoutBracket(
  matches: readonly BracketLayoutMatch[],
  options: BracketLayoutOptions,
): BracketLayout {
  const { pillW, pillH, colGap, inGap, outGap } = options;
  const main = matches.filter((m) => !m.isThirdPlace);
  if (main.length === 0) {
    return { pills: [], connectors: [], champion: null, width: 0, height: 0 };
  }

  const R = Math.max(...main.map((m) => m.roundNo));
  const finalMatch = main.find((m) => m.roundNo === R);
  if (!finalMatch) throw new DomainError('bracket_validation_failed', { reason: 'no_final' });

  const colPitch = pillW + colGap;
  const geo = { pillW, pillH, colGap, inGap, outGap };

  return options.orientation === 'symmetric'
    ? layoutSymmetric(main, finalMatch, R, colPitch, geo)
    : layoutHorizontal(main, finalMatch, R, colPitch, geo, options.advColW);
}

interface Geo {
  pillW: number;
  pillH: number;
  colGap: number;
  inGap: number;
  outGap: number;
}

/** scope（完全二分ブラケット）内でピルの Y を決める。slot ピル＝その枠に入る子試合の中央。 */
function computeY(scope: readonly BracketLayoutMatch[], geo: Geo): Map<string, number> {
  const y = new Map<string, number>();
  const rounds = [...new Set(scope.map((m) => m.roundNo))].sort((a, b) => a - b);
  const r1 = rounds[0]!;
  const pitch = 2 * geo.pillH + geo.inGap + geo.outGap;

  const r1matches = scope.filter((m) => m.roundNo === r1).sort((a, b) => a.posInRound - b.posInRound);
  r1matches.forEach((m, i) => {
    y.set(`${m.key}:a`, i * pitch);
    y.set(`${m.key}:b`, i * pitch + geo.pillH + geo.inGap);
  });

  for (let ri = 1; ri < rounds.length; ri++) {
    const r = rounds[ri]!;
    const rmatches = scope.filter((m) => m.roundNo === r).sort((a, b) => a.posInRound - b.posInRound);
    const children = scope
      .filter((m) => m.roundNo === rounds[ri - 1])
      .sort((a, b) => a.posInRound - b.posInRound);
    rmatches.forEach((m, i) => {
      const cmA = children[2 * i];
      const cmB = children[2 * i + 1];
      const yA = cmA ? (y.get(`${cmA.key}:a`)! + y.get(`${cmA.key}:b`)!) / 2 : 0;
      const yB = cmB ? (y.get(`${cmB.key}:a`)! + y.get(`${cmB.key}:b`)!) / 2 : 0;
      y.set(`${m.key}:a`, yA);
      y.set(`${m.key}:b`, yB);
    });
  }
  return y;
}

function center(p: XY, geo: Geo): XY {
  return { x: p.x, y: p.y + geo.pillH / 2 };
}

/** 横型：左→右。2ピルを束ねて右の勝者ピルへ。advColW 指定時は2回戦以降の列幅を細くする（スマホ用）。 */
function layoutHorizontal(
  main: readonly BracketLayoutMatch[],
  finalMatch: BracketLayoutMatch,
  R: number,
  colPitch: number,
  geo: Geo,
  advColW?: number,
): BracketLayout {
  const y = computeY(main, geo);
  const variable = advColW != null && advColW > 0;
  // 列幅：1回戦は pillW（名前を出す）、2回戦以降は advColW（線だけなので細く）
  const wOf = (r: number): number => (variable && r > 1 ? advColW : geo.pillW);
  const xOf = (r: number): number => {
    if (!variable) return (r - 1) * colPitch;
    if (r <= 1) return 0;
    return geo.pillW + geo.colGap + (r - 2) * (advColW + geo.colGap);
  };

  const pos = new Map<string, XY>(); // `${key}:${slot}` -> top-left
  const pills: BracketPill[] = [];
  for (const m of main) {
    const x = xOf(m.roundNo);
    const w = wOf(m.roundNo);
    for (const slot of ['a', 'b'] as const) {
      const yy = y.get(`${m.key}:${slot}`)!;
      pos.set(`${m.key}:${slot}`, { x, y: yy });
      pills.push({ matchKey: m.key, slot, roundNo: m.roundNo, x, y: yy, w, h: geo.pillH, side: 'center' });
    }
  }

  // 優勝（決勝の右、決勝2ピルの中央）
  const champX = variable ? xOf(R) + wOf(R) + geo.colGap : R * colPitch;
  const champY = (y.get(`${finalMatch.key}:a`)! + y.get(`${finalMatch.key}:b`)!) / 2;
  const champion: BracketChampion = { x: champX, y: champY, w: geo.pillW, h: geo.pillH };

  const connectors: BracketConnector[] = [];
  for (const m of main) {
    const parentCenter = parentPillCenter(m, pos, champion, R, geo, 'right');
    connectors.push(bracketConnector(m, pos, parentCenter, geo, 'right', wOf(m.roundNo)));
  }

  const width = champX + champion.w;
  const height = Math.max(...pills.map((p) => p.y + p.h), champion.y + champion.h);
  return { pills, connectors, champion, width, height };
}

/** 左右対称：左半分は左→中央、右半分は右→中央、決勝の2ピルは中央の両脇、優勝は中央。 */
function layoutSymmetric(
  main: readonly BracketLayoutMatch[],
  finalMatch: BracketLayoutMatch,
  R: number,
  colPitch: number,
  geo: Geo,
): BracketLayout {
  const nonFinal = main.filter((m) => m.roundNo < R);
  const sideOf = (m: BracketLayoutMatch): BracketSide => {
    const mc = main.filter((x) => x.roundNo === m.roundNo).length;
    return m.posInRound < mc / 2 ? 'left' : 'right';
  };
  const left = nonFinal.filter((m) => sideOf(m) === 'left');
  const right = nonFinal.filter((m) => sideOf(m) === 'right');
  const leftY = computeY(left, geo);
  const rightY = computeY(right, geo);

  const pos = new Map<string, XY>();
  const pills: BracketPill[] = [];

  for (const m of left) {
    const x = (m.roundNo - 1) * colPitch;
    for (const slot of ['a', 'b'] as const) {
      const yy = leftY.get(`${m.key}:${slot}`)!;
      pos.set(`${m.key}:${slot}`, { x, y: yy });
      pills.push({ matchKey: m.key, slot, roundNo: m.roundNo, x, y: yy, w: geo.pillW, h: geo.pillH, side: 'left' });
    }
  }
  for (const m of right) {
    const x = (2 * R - m.roundNo + 1) * colPitch;
    for (const slot of ['a', 'b'] as const) {
      const yy = rightY.get(`${m.key}:${slot}`)!;
      pos.set(`${m.key}:${slot}`, { x, y: yy });
      pills.push({ matchKey: m.key, slot, roundNo: m.roundNo, x, y: yy, w: geo.pillW, h: geo.pillH, side: 'right' });
    }
  }

  // 決勝の2ピル：左準決勝の勝者（左の finalist）と右準決勝の勝者（右の finalist）
  const leftSF = left.filter((m) => m.roundNo === R - 1).sort((a, b) => a.posInRound - b.posInRound)[0];
  const rightSF = right.filter((m) => m.roundNo === R - 1).sort((a, b) => a.posInRound - b.posInRound)[0];
  const leftFinalistY = leftSF ? (leftY.get(`${leftSF.key}:a`)! + leftY.get(`${leftSF.key}:b`)!) / 2 : 0;
  const rightFinalistY = rightSF ? (rightY.get(`${rightSF.key}:a`)! + rightY.get(`${rightSF.key}:b`)!) / 2 : 0;
  const leftFinalistX = (R - 1) * colPitch;
  const rightFinalistX = (R + 1) * colPitch;
  pos.set(`${finalMatch.key}:a`, { x: leftFinalistX, y: leftFinalistY });
  pos.set(`${finalMatch.key}:b`, { x: rightFinalistX, y: rightFinalistY });
  pills.push({ matchKey: finalMatch.key, slot: 'a', roundNo: R, x: leftFinalistX, y: leftFinalistY, w: geo.pillW, h: geo.pillH, side: 'left' });
  pills.push({ matchKey: finalMatch.key, slot: 'b', roundNo: R, x: rightFinalistX, y: rightFinalistY, w: geo.pillW, h: geo.pillH, side: 'right' });

  // 優勝（中央、決勝2ピルの中央）
  const champX = R * colPitch;
  const champY = (leftFinalistY + rightFinalistY) / 2;
  const champion: BracketChampion = { x: champX, y: champY, w: geo.pillW, h: geo.pillH };

  const connectors: BracketConnector[] = [];
  // 左側の試合（準決勝までは右向きに束ねて親へ、準決勝は finalist-left へ）
  for (const m of left) {
    const parentCenter = parentPillCenter(m, pos, champion, R, geo, 'right');
    connectors.push(bracketConnector(m, pos, parentCenter, geo, 'right'));
  }
  for (const m of right) {
    const parentCenter = parentPillCenter(m, pos, champion, R, geo, 'left');
    connectors.push(bracketConnector(m, pos, parentCenter, geo, 'left'));
  }
  // 決勝 → 優勝（左右から中央へ）
  connectors.push(finalToChampion(finalMatch, pos, champion, geo));

  const width = Math.max(...pills.map((p) => p.x + p.w), champion.x + champion.w);
  const height = Math.max(...pills.map((p) => p.y + p.h), champion.y + champion.h);
  return { pills, connectors, champion, width, height };
}

/** 試合 m の勝者が入る親ピルの中央座標 */
function parentPillCenter(
  m: BracketLayoutMatch,
  pos: Map<string, XY>,
  champion: BracketChampion,
  R: number,
  geo: Geo,
  dir: 'left' | 'right',
): XY {
  if (m.roundNo === R) {
    return { x: champion.x + (dir === 'right' ? 0 : geo.pillW), y: champion.y + geo.pillH / 2 };
  }
  const parentKey = m.nextMatchKey;
  const slot = m.nextSlot ?? 'a';
  const pp = parentKey ? pos.get(`${parentKey}:${slot}`) : undefined;
  if (!pp) {
    // 親が未配置（通常は起きない）→ 自分の中央を返す
    const self = pos.get(`${m.key}:a`)!;
    return center(self, geo);
  }
  return { x: pp.x + (dir === 'right' ? 0 : geo.pillW), y: pp.y + geo.pillH / 2 };
}

/** 2ピルを縦バーで束ね、勝者側＋onward を親ピルへ伸ばす折れ線。selfW はこの試合のピル幅（横型の細い列に対応）。 */
function bracketConnector(
  m: BracketLayoutMatch,
  pos: Map<string, XY>,
  parentCenter: XY,
  geo: Geo,
  dir: 'left' | 'right',
  selfW: number = geo.pillW,
): BracketConnector {
  const a = pos.get(`${m.key}:a`)!;
  const b = pos.get(`${m.key}:b`)!;
  const ay = a.y + geo.pillH / 2;
  const by = b.y + geo.pillH / 2;
  const edge = (p: XY) => (dir === 'right' ? p.x + selfW : p.x);
  const barX = dir === 'right' ? a.x + selfW + geo.colGap / 2 : a.x - geo.colGap / 2;

  const segments: BracketConnectorSeg[] = [
    { kind: 'a', points: [{ x: edge(a), y: ay }, { x: barX, y: ay }] },
    { kind: 'b', points: [{ x: edge(b), y: by }, { x: barX, y: by }] },
    { kind: 'bar', points: [{ x: barX, y: ay }, { x: barX, y: by }] },
    { kind: 'onward', points: [{ x: barX, y: parentCenter.y }, { x: parentCenter.x, y: parentCenter.y }] },
  ];
  return { matchKey: m.key, decided: m.decided, winnerSlot: m.winnerSlot, toChampion: false, segments };
}

/** 決勝の左右2ピル → 中央の優勝 */
function finalToChampion(
  finalMatch: BracketLayoutMatch,
  pos: Map<string, XY>,
  champion: BracketChampion,
  geo: Geo,
): BracketConnector {
  const a = pos.get(`${finalMatch.key}:a`)!; // 左
  const b = pos.get(`${finalMatch.key}:b`)!; // 右
  const ay = a.y + geo.pillH / 2;
  const by = b.y + geo.pillH / 2;
  const cy = champion.y + geo.pillH / 2;
  const segments: BracketConnectorSeg[] = [
    {
      kind: 'a',
      points: [
        { x: a.x + geo.pillW, y: ay },
        { x: champion.x, y: cy },
      ],
    },
    {
      kind: 'b',
      points: [
        { x: b.x, y: by },
        { x: champion.x + geo.pillW, y: cy },
      ],
    },
  ];
  return { matchKey: finalMatch.key, decided: finalMatch.decided, winnerSlot: finalMatch.winnerSlot, toChampion: true, segments };
}

export { CHAMPION_KEY };
