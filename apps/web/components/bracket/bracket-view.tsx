'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import { layoutBracket, type BracketLayoutMatch } from '@darts/domain';

import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { cx } from '@/lib/cx';
import type { BracketNode } from '@/lib/demo';
import { t } from '@/lib/messages';

const PILL_W = 168;
const PILL_H = 32;
const COL_GAP = 40;
const IN_GAP = 6;
const OUT_GAP = 26;
const HEAD_H = 28;

const RED = 'var(--danger-solid)';
const SELF = 'var(--accent-solid)';
const DIM = 'var(--border-subtle)';

type Orientation = 'responsive' | 'symmetric' | 'horizontal';
type Slot = 'a' | 'b';

function useWide(min = 1024): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width:${min}px)`);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [min]);
  return wide;
}

export function BracketView({
  nodes,
  myTeamId,
  slug,
  orientation = 'responsive',
  maxScale = 2.4,
  bleed = true,
}: {
  nodes: readonly BracketNode[];
  myTeamId: string | null;
  slug: string;
  orientation?: Orientation;
  maxScale?: number;
  /** 広い画面で 560px 列から中央そろえで広げる（参加者画面用）。P-09 は false で全幅 */
  bleed?: boolean;
}) {
  const wide = useWide();
  const mode: 'horizontal' | 'symmetric' =
    orientation === 'responsive' ? (wide ? 'symmetric' : 'horizontal') : orientation;

  const third = nodes.find((n) => n.isThirdPlace) ?? null;

  const { layout, byMatch, feederRef, finalKey } = useMemo(() => {
    const main = nodes.filter((n) => !n.isThirdPlace);
    const input: BracketLayoutMatch[] = main.map((n) => ({
      key: n.bracketKey,
      roundNo: n.roundNo,
      posInRound: n.posInRound,
      nextMatchKey: n.nextMatchKey,
      nextSlot: n.nextSlot,
      isThirdPlace: false,
      decided: n.decided,
      winnerSlot: n.winnerTeamId == null ? null : n.winnerTeamId === n.teamAId ? 'a' : 'b',
    }));
    const layout = layoutBracket(input, {
      orientation: mode,
      pillW: PILL_W,
      pillH: PILL_H,
      colGap: COL_GAP,
      inGap: IN_GAP,
      outGap: OUT_GAP,
    });
    const byMatch = new Map(main.map((n) => [n.bracketKey, n]));
    const feederRef = new Map<string, string>();
    for (const n of main) {
      if (n.nextMatchKey && n.nextSlot) {
        feederRef.set(`${n.nextMatchKey}:${n.nextSlot}`, t.bracket.winnerOf(`${n.roundLabel}${n.posInRound + 1}`));
      }
    }
    const maxRound = Math.max(...main.map((n) => n.roundNo));
    const finalKey = main.find((n) => n.roundNo === maxRound)?.bracketKey ?? null;
    return { layout, byMatch, feederRef, finalKey };
  }, [nodes, mode]);

  const headings = useMemo(() => {
    const seen = new Map<string, { x: number; label: string }>();
    for (const p of layout.pills) {
      const node = byMatch.get(p.matchKey);
      if (!node) continue;
      const k = `${p.roundNo}:${p.side}`;
      if (!seen.has(k)) seen.set(k, { x: p.x, label: node.roundLabel });
    }
    const arr = [...seen.values()];
    if (layout.champion && mode === 'horizontal') arr.push({ x: layout.champion.x, label: t.bracket.champion });
    return arr;
  }, [layout, byMatch, mode]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setContainerW(el.clientWidth));
    ro.observe(el);
    setContainerW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const [fit, setFit] = useState(false);
  const stageW = layout.width;
  const stageH = HEAD_H + layout.height;

  let scale = 1;
  if (mode === 'symmetric') {
    scale = containerW ? Math.min(maxScale, Math.max(0.5, containerW / stageW)) : 1;
  } else if (fit) {
    scale = containerW ? Math.min(1, containerW / stageW) : 1;
  }

  // 初期表示：自分のチームの位置へ寄せる（横型のみ）
  useEffect(() => {
    if (mode !== 'horizontal' || fit || !myTeamId) return;
    const el = scrollRef.current;
    if (!el) return;
    let best: { x: number; r: number } | null = null;
    for (const p of layout.pills) {
      const n = byMatch.get(p.matchKey);
      if (!n) continue;
      const teamId = p.slot === 'a' ? n.teamAId : n.teamBId;
      if (teamId === myTeamId && (!best || p.roundNo > best.r)) best = { x: p.x, r: p.roundNo };
    }
    if (best) el.scrollLeft = Math.max(0, best.x - 24);
  }, [mode, fit, myTeamId, layout, byMatch]);

  const [sel, setSel] = useState<BracketNode | null>(null);

  const championName = useMemo(() => {
    const f = finalKey ? byMatch.get(finalKey) : null;
    if (!f || f.winnerTeamId == null) return null;
    return f.winnerTeamId === f.teamAId ? f.teamA : f.teamB;
  }, [finalKey, byMatch]);
  const championTeam = finalKey ? (byMatch.get(finalKey)?.winnerTeamId ?? null) : null;
  const champIsMine = championTeam != null && championTeam === myTeamId;

  // 中央パネルの幅（左右対称は横に広げ、決勝→優勝の線をパネル端まで伸ばす）
  const champExt = mode === 'symmetric' ? COL_GAP / 2 : 0;

  // 勝ち上がり線：勝者＝太い赤の実線、敗者・未定＝細い淡線。罫線→赤→自分 の順で重ねる。
  // 縦線（bar）は決着時に「勝者側の半分だけ」色線にして、横線→縦線→次ラウンドの赤を連続させる。
  const segs = useMemo(() => {
    const out: { d: string; stroke: string; w: number; z: number }[] = [];
    const WIN_W = 3.5;
    const DIM_W = 1.25;
    const line = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} L${x1} ${y1}`;
    for (const c of layout.connectors) {
      const node = byMatch.get(c.matchKey);
      const selfWin = !!node && node.winnerTeamId != null && node.winnerTeamId === myTeamId;
      const winColor = selfWin ? SELF : RED;
      const winZ = selfWin ? 3 : 2;
      const onwardSeg = c.segments.find((s) => s.kind === 'onward');
      const winnerSeg = c.winnerSlot ? c.segments.find((s) => s.kind === c.winnerSlot) : undefined;
      const junctionY = onwardSeg?.points[0]?.y;

      for (const s of c.segments) {
        // 縦線：決着時は勝者の高さ→分岐点を色線、分岐点→敗者の高さを淡線に分割
        if (s.kind === 'bar') {
          const x = s.points[0]!.x;
          const y0 = s.points[0]!.y;
          const y1 = s.points[1]!.y;
          if (c.decided && winnerSeg && junctionY != null) {
            const winY = winnerSeg.points[1]!.y;
            const loseY = winY === y0 ? y1 : y0;
            out.push({ d: line(x, winY, x, junctionY), stroke: winColor, w: WIN_W, z: winZ });
            out.push({ d: line(x, junctionY, x, loseY), stroke: DIM, w: DIM_W, z: 0 });
          } else {
            out.push({ d: line(x, y0, x, y1), stroke: DIM, w: DIM_W, z: 0 });
          }
          continue;
        }

        const isWinnerPath = c.decided && (s.kind === c.winnerSlot || s.kind === 'onward');
        const stroke = isWinnerPath ? winColor : DIM;
        const w = isWinnerPath ? WIN_W : DIM_W;
        const z = isWinnerPath ? winZ : 0;
        // 決勝→優勝の線は中央パネルの左右端まで伸ばして、パネルへつながって見せる
        let pts = s.points;
        if (c.toChampion && champExt && (s.kind === 'a' || s.kind === 'b')) {
          pts = pts.map((p, i) =>
            i === pts.length - 1 ? { x: p.x + (s.kind === 'a' ? -champExt : champExt), y: p.y } : p,
          );
        }
        const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
        out.push({ d, stroke, w, z });
      }
    }

    // 左右対称（PC・掲示）では2回戦以降の名前を省くので、枠の分だけ線が途切れる。枠の位置をブリッジでつなぐ。
    // その試合に勝って次へ進むチームだけ赤（自分はターコイズ）の実線＝勝者の赤い線が優勝まで途切れず続く。
    // 負けたチームの枠は淡線にして、赤い線はそのチームが敗れたノードで止まって見える。
    // 横型（スマホ）は各回戦の枠を名前付きで表示するためブリッジ不要。
    for (const p of mode === 'symmetric' ? layout.pills : []) {
      if (p.roundNo <= 1) continue;
      const node = byMatch.get(p.matchKey);
      if (!node) continue;
      const teamId = p.slot === 'a' ? node.teamAId : node.teamBId;
      if (teamId == null) continue;
      const won = node.winnerTeamId != null && node.winnerTeamId === teamId;
      const mine = teamId === myTeamId;
      const y = p.y + p.h / 2;
      out.push({
        d: line(p.x, y, p.x + p.w, y),
        stroke: won ? (mine ? SELF : RED) : DIM,
        w: won ? WIN_W : DIM_W,
        z: won ? (mine ? 3 : 2) : 0,
      });
    }

    return out.sort((a, b) => a.z - b.z);
  }, [layout, byMatch, myTeamId, champExt, mode]);

  // スコアは枠の中ではなく、参照画像のように線の肘（バーの手前）に置く
  const scoreTags = useMemo(() => {
    const out: { x: number; y: number; legs: number; win: boolean; mine: boolean }[] = [];
    for (const c of layout.connectors) {
      const node = byMatch.get(c.matchKey);
      if (!node) continue;
      for (const slot of ['a', 'b'] as const) {
        const legs = slot === 'a' ? node.legsA : node.legsB;
        if (legs == null) continue;
        const seg = c.segments.find((s) => s.kind === slot);
        if (!seg || seg.points.length < 2) continue;
        const p0 = seg.points[0]!;
        const p1 = seg.points[1]!;
        const teamId = slot === 'a' ? node.teamAId : node.teamBId;
        out.push({
          x: p0.x + (p1.x - p0.x) * 0.58,
          y: p0.y,
          legs,
          win: node.winnerTeamId != null && node.winnerTeamId === teamId,
          mine: myTeamId != null && teamId === myTeamId,
        });
      }
    }
    return out;
  }, [layout, byMatch, myTeamId]);

  // 試合中の「試合中 ◯番台」キャプション（各試合の下のピルの下に）
  const liveCaptions = useMemo(() => {
    const out: { x: number; y: number; label: string }[] = [];
    const byKey = new Map(layout.pills.map((p) => [`${p.matchKey}:${p.slot}`, p]));
    for (const n of nodes) {
      if (n.isThirdPlace || n.state !== 'in_progress') continue;
      const pa = byKey.get(`${n.bracketKey}:a`);
      const pb = byKey.get(`${n.bracketKey}:b`);
      if (!pa || !pb) continue;
      const low = pa.y >= pb.y ? pa : pb;
      out.push({ x: low.x, y: low.y + PILL_H, label: n.boardName ? t.bracket.onBoard(n.boardName) : t.state.in_progress });
    }
    return out;
  }, [layout, nodes]);

  const stageStyle: React.CSSProperties = {
    width: stageW,
    height: stageH,
    transform: scale !== 1 ? `scale(${scale})` : undefined,
    transformOrigin: 'top left',
  };
  const scrollable = mode === 'horizontal' && !fit;

  return (
    <div className={cx(bleed ? 'bk-bleed' : 'w-full')}>
      {mode === 'horizontal' && (
        <div className="mb-2 flex justify-end">
          <Button variant="ghost" size="md" className="min-h-[44px] px-3 text-[13px]" onClick={() => setFit((v) => !v)} aria-pressed={fit}>
            {fit ? t.bracket.fitReset : t.bracket.fitAll}
          </Button>
        </div>
      )}

      <div
        ref={scrollRef}
        className={cx(scrollable ? 'overflow-x-auto' : 'overflow-hidden', 'overscroll-x-contain')}
        style={{ scrollSnapType: scrollable ? 'x proximity' : undefined, height: scale !== 1 ? stageH * scale : stageH }}
        tabIndex={scrollable ? 0 : undefined}
        role={scrollable ? 'group' : undefined}
        aria-label={scrollable ? t.bracket.scrollHint : undefined}
      >
        <div className="relative" style={stageStyle}>
          {/* ラウンド見出し */}
          {headings.map((h) => (
            <div
              key={`${h.label}-${h.x}`}
              className="absolute text-center text-[12px] font-medium text-muted"
              style={{ left: h.x, top: 0, width: PILL_W, height: HEAD_H, scrollSnapAlign: scrollable ? 'start' : undefined }}
            >
              {h.label}
            </div>
          ))}

          {/* 勝ち上がりの線（SVG 1枚） */}
          <svg
            className="pointer-events-none absolute"
            style={{ left: 0, top: HEAD_H, width: layout.width, height: layout.height, overflow: 'visible' }}
            aria-hidden
          >
            {segs.map((s, i) => (
              <path key={i} d={s.d} fill="none" stroke={s.stroke} strokeWidth={s.w} strokeLinejoin="round" strokeLinecap="round" />
            ))}
          </svg>

          {/* スコア（線の肘に白チップで載せる＝参照画像の見え方） */}
          {scoreTags.map((s, i) => (
            <span
              key={i}
              className="tnum pointer-events-none absolute z-[1] rounded-[4px] bg-surface px-1 text-[11px] font-semibold leading-none"
              style={{
                left: s.x,
                top: s.y + HEAD_H,
                transform: 'translate(-50%, -50%)',
                color: s.mine ? 'var(--accent-text)' : s.win ? 'var(--text)' : 'var(--text-muted)',
              }}
              aria-hidden
            >
              {s.legs}
            </span>
          ))}

          {/* 出場者ピル。左右対称（PC・掲示）は名前を最初の回戦だけに出し、以降は赤い線を辿らせてスッキリさせる。
              横型（スマホ）は各回戦を名前付きで表示（スクロールで1列ずつ見るため文脈が必要）。 */}
          {layout.pills.map((p) => {
            if (mode === 'symmetric' && p.roundNo > 1) return null;
            const node = byMatch.get(p.matchKey);
            if (!node) return null;
            return (
              <Pill
                key={`${p.matchKey}:${p.slot}`}
                node={node}
                slot={p.slot}
                x={p.x}
                y={p.y + HEAD_H}
                myTeamId={myTeamId}
                feederRef={feederRef}
                onSelect={() => setSel(node)}
              />
            );
          })}

          {/* 試合中キャプション */}
          {liveCaptions.map((c, i) => (
            <span
              key={i}
              className="absolute flex items-center gap-1 text-[11px] font-medium text-live-text"
              style={{ left: c.x + 2, top: c.y + HEAD_H + 1, width: PILL_W }}
            >
              <span className="animate-live size-1.5 rounded-full" style={{ backgroundColor: 'var(--live-solid)' }} aria-hidden />
              {c.label}
            </span>
          ))}

          {/* 優勝（中央の主役パネル。確定時はターコイズのグラデで強調＝大会完了の特別扱い） */}
          {layout.champion &&
            (() => {
              const cxc = layout.champion.x + PILL_W / 2;
              const cyc = layout.champion.y + HEAD_H + PILL_H / 2;
              const big = mode === 'symmetric';
              const W = big ? PILL_W + COL_GAP : PILL_W;
              const H = big ? 128 : 54;
              const decided = championName != null;
              const ink = decided ? 'var(--accent-contrast)' : 'var(--text-muted)';
              return (
                <div
                  className={cx(
                    'absolute z-[2] flex flex-col items-center justify-center rounded-[14px] px-3 text-center',
                    big ? 'gap-1' : 'gap-0.5',
                  )}
                  style={{
                    left: cxc - W / 2,
                    top: cyc - H / 2,
                    width: W,
                    height: H,
                    background: decided ? 'var(--grad-primary)' : 'var(--bg-subtle)',
                    border: decided ? 'none' : `1px solid ${champIsMine ? SELF : 'var(--border)'}`,
                    boxShadow: decided ? 'var(--shadow-primary)' : 'none',
                  }}
                >
                  <span className="text-[10px] font-bold tracking-[0.14em]" style={{ color: ink, opacity: decided ? 0.9 : 1 }}>
                    {t.bracket.champion}
                  </span>
                  <span
                    className={cx('clip font-bold', big ? 'text-[17px]' : 'text-[13px]')}
                    style={{ color: ink, maxWidth: W - 24 }}
                  >
                    {championName ?? t.bracket.tbd}
                  </span>
                </div>
              );
            })()}
        </div>
      </div>

      {/* 3位決定戦（本体の下に別掲） */}
      {third && (
        <section className="mt-6">
          <h3 className="mb-2 text-[12px] font-medium text-muted">{third.roundLabel}</h3>
          <div className="relative max-w-[360px]" style={{ height: PILL_H * 2 + IN_GAP }}>
            <Pill node={third} slot="a" x={0} y={0} myTeamId={myTeamId} feederRef={feederRef} onSelect={() => setSel(third)} fullWidth />
            <Pill node={third} slot="b" x={0} y={PILL_H + IN_GAP} myTeamId={myTeamId} feederRef={feederRef} onSelect={() => setSel(third)} fullWidth />
          </div>
        </section>
      )}

      {sel && <DetailSheet node={sel} myTeamId={myTeamId} slug={slug} onClose={() => setSel(null)} />}
    </div>
  );
}

function Pill({
  node,
  slot,
  x,
  y,
  myTeamId,
  feederRef,
  onSelect,
  fullWidth = false,
}: {
  node: BracketNode;
  slot: Slot;
  x: number;
  y: number;
  myTeamId: string | null;
  feederRef: Map<string, string>;
  onSelect: () => void;
  fullWidth?: boolean;
}) {
  const teamId = slot === 'a' ? node.teamAId : node.teamBId;
  const name = slot === 'a' ? node.teamA : node.teamB;
  const seed = slot === 'a' ? node.seedA : node.seedB;
  const legs = slot === 'a' ? node.legsA : node.legsB;

  const isWinner = node.winnerTeamId != null && node.winnerTeamId === teamId;
  const isLoser = node.winnerTeamId != null && !isWinner && teamId != null;
  const isMine = myTeamId != null && teamId === myTeamId;
  const live = node.state === 'in_progress' && teamId != null;

  let content: string;
  let placeholder = false;
  if (teamId != null) {
    content = name;
  } else if (node.isBye) {
    content = t.bracket.walkover;
    placeholder = true;
  } else {
    content = feederRef.get(`${node.bracketKey}:${slot}`) ?? t.bracket.tbd;
    placeholder = true;
  }

  // 枠の見え方：勝者・自分＝明るい／敗者・未定＝グレー／試合中＝live
  const borderColor = isMine
    ? SELF
    : live
      ? 'var(--live-solid)'
      : isWinner
        ? 'var(--text)'
        : isLoser || placeholder
          ? 'var(--border)'
          : 'var(--border-strong)';
  const textColor = isMine
    ? 'var(--accent-text)'
    : isWinner
      ? 'var(--text)'
      : isLoser || placeholder
        ? 'var(--text-muted)'
        : 'var(--text)';
  const bright = isWinner || isMine;

  return (
    <button
      type="button"
      data-testid="bk-pill"
      onClick={onSelect}
      className={cx('flex items-center gap-1.5 rounded-[7px] border bg-surface px-3 text-left', fullWidth ? 'relative w-full' : 'absolute')}
      style={{
        ...(fullWidth ? {} : { left: x, top: y, width: PILL_W }),
        height: PILL_H,
        borderColor,
        borderWidth: bright || live ? 2 : 1,
      }}
    >
      {seed && <span className="tnum shrink-0 text-[10px] text-muted">{seed}</span>}
      <span className={cx('clip min-w-0 flex-1 text-[12px]', bright && 'font-semibold')} style={{ color: textColor }}>
        {content}
      </span>
      {/* スコアは本体では線の肘に出すため枠内には出さない。3位決定戦（fullWidth）だけ枠内に表示 */}
      {fullWidth && legs != null && (
        <span className="tnum shrink-0 text-[12px]" style={{ color: isMine ? 'var(--accent-text)' : isWinner ? 'var(--text)' : 'var(--text-muted)' }}>
          {legs}
        </span>
      )}
    </button>
  );
}

function DetailSheet({
  node,
  myTeamId,
  slug,
  onClose,
}: {
  node: BracketNode;
  myTeamId: string | null;
  slug: string;
  onClose: () => void;
}) {
  const mine = myTeamId != null && (node.teamAId === myTeamId || node.teamBId === myTeamId);
  const ready = node.teamAId != null && node.teamBId != null;
  const canReport = mine && ready && (node.state === 'called' || node.state === 'in_progress');
  const result =
    node.legsA != null && node.legsB != null ? `${node.legsA} - ${node.legsB}` : node.state === 'walkover' ? t.bracket.walkover : '—';

  return (
    <Sheet open onClose={onClose} labelledBy="bk-detail-title">
      <h2 id="bk-detail-title" className="text-[17px] font-semibold text-fg">
        {node.roundLabel}
      </h2>
      <div className="mt-3 divide-y divide-line-subtle border-y border-line-subtle">
        <DetailTeam node={node} slot="a" myTeamId={myTeamId} />
        <DetailTeam node={node} slot="b" myTeamId={myTeamId} />
      </div>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
        <dt className="text-muted">{t.bracket.detail.result}</dt>
        <dd className="tnum text-fg">{result}</dd>
        {node.boardName && (
          <>
            <dt className="text-muted">{t.bracket.detail.board}</dt>
            <dd className="text-fg">{node.boardName}</dd>
          </>
        )}
      </dl>
      {canReport ? (
        <Link href={{ pathname: '/t/report/', query: { s: slug, m: node.id } }} className="mt-5 block" onClick={onClose}>
          <Button variant="primary" size="lg" className="w-full">
            {t.report.title}
          </Button>
        </Link>
      ) : (
        <Button variant="secondary" size="lg" className="mt-5 w-full" onClick={onClose}>
          {t.report.back}
        </Button>
      )}
    </Sheet>
  );
}

function DetailTeam({ node, slot, myTeamId }: { node: BracketNode; slot: Slot; myTeamId: string | null }) {
  const teamId = slot === 'a' ? node.teamAId : node.teamBId;
  const name = slot === 'a' ? node.teamA : node.teamB;
  const seed = slot === 'a' ? node.seedA : node.seedB;
  const legs = slot === 'a' ? node.legsA : node.legsB;
  const isWinner = node.winnerTeamId != null && node.winnerTeamId === teamId;
  const isMine = myTeamId != null && teamId === myTeamId;
  return (
    <div className="flex items-center justify-between gap-2 py-3">
      <span className="flex min-w-0 items-center gap-2">
        {seed && <span className="tnum shrink-0 text-[12px] text-muted">{seed}</span>}
        <span
          className={cx('clip text-[15px]', (isWinner || isMine) && 'font-semibold')}
          style={{ color: isMine ? 'var(--accent-text)' : isWinner ? 'var(--text)' : 'var(--text-muted)' }}
        >
          {teamId != null ? name : node.isBye ? t.bracket.walkover : t.bracket.tbd}
        </span>
      </span>
      {legs != null && <span className="tnum text-[15px] text-fg">{legs}</span>}
    </div>
  );
}
