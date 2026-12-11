'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import { layoutBracket, type BracketLayoutMatch } from '@darts/domain';

import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { cx } from '@/lib/cx';
import type { BracketNode } from '@/lib/demo';
import { t } from '@/lib/messages';

// 左右対称（PC・掲示）と、横型コンパクト（スマホ＝1画面に収める）でサイズを分ける。
const GEO_SYM = { pillW: 168, pillH: 32, colGap: 40, inGap: 6, outGap: 26 };
// スマホ：1回戦だけ名前を出す幅、2回戦以降は advColW で細い線だけの列にして横幅を節約。縦に伸ばす。
const GEO_H = { pillW: 124, pillH: 30, colGap: 12, inGap: 5, outGap: 22, advColW: 14 };

const RED = 'var(--bracket-line)'; // 勝ち上がり線（ユーザー指定 #ff926c）
const SELF = 'var(--accent-solid)';
const DIM = 'var(--border-subtle)';
const WIN_W = 3.5;
const DIM_W = 1.25;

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
  /** 広い画面で列から中央そろえで広げる（参加者画面用）。P-09 は false で全幅 */
  bleed?: boolean;
}) {
  const wide = useWide();
  const mode: 'horizontal' | 'symmetric' =
    orientation === 'responsive' ? (wide ? 'symmetric' : 'horizontal') : orientation;
  const geo = mode === 'symmetric' ? GEO_SYM : GEO_H;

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
      pillW: geo.pillW,
      pillH: geo.pillH,
      colGap: geo.colGap,
      inGap: geo.inGap,
      outGap: geo.outGap,
      ...(mode === 'horizontal' ? { advColW: GEO_H.advColW } : {}),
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
  }, [nodes, mode, geo]);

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

  const stageW = layout.width;
  const stageH = layout.height;

  // どちらのモードも横スクロールせず幅に収める。左右対称は小さい表を拡大してもよい。
  let scale = 1;
  if (containerW && stageW) {
    scale = mode === 'symmetric' ? Math.min(maxScale, Math.max(0.5, containerW / stageW)) : Math.min(1, containerW / stageW);
  }

  const [sel, setSel] = useState<BracketNode | null>(null);

  const championName = useMemo(() => {
    const f = finalKey ? byMatch.get(finalKey) : null;
    if (!f || f.winnerTeamId == null) return null;
    return f.winnerTeamId === f.teamAId ? f.teamA : f.teamB;
  }, [finalKey, byMatch]);
  const championTeam = finalKey ? (byMatch.get(finalKey)?.winnerTeamId ?? null) : null;
  const champIsMine = championTeam != null && championTeam === myTeamId;

  // 左右対称は決勝→優勝の線を中央パネルの端まで伸ばす
  const champExt = mode === 'symmetric' ? geo.colGap / 2 : 0;

  // 勝ち上がり線：勝者＝太い実線(#ff926c／自分はターコイズ)、敗者・未定＝細い淡線。
  // 縦線(bar)は決着時に勝者側の半分だけ色線にして、横→縦→次ラウンドの線を連続させる。
  // 名前を省いた2回戦以降の枠は、勝者の枠だけブリッジ(色の実線)でつないで優勝まで途切れさせない。
  const segs = useMemo(() => {
    const out: { d: string; stroke: string; w: number; z: number }[] = [];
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
        let pts = s.points;
        if (c.toChampion && champExt && (s.kind === 'a' || s.kind === 'b')) {
          pts = pts.map((p, i) => (i === pts.length - 1 ? { x: p.x + (s.kind === 'a' ? -champExt : champExt), y: p.y } : p));
        }
        const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
        out.push({ d, stroke, w, z });
      }
    }

    // ブリッジ（2回戦以降は名前を出さず枠が無いので、勝者の枠位置を色線でつなぐ）
    for (const p of layout.pills) {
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
  }, [layout, byMatch, myTeamId, champExt]);

  // 試合中の「試合中 ◯番台」キャプション
  const liveCaptions = useMemo(() => {
    const out: { x: number; y: number; label: string }[] = [];
    const byKey = new Map(layout.pills.map((p) => [`${p.matchKey}:${p.slot}`, p]));
    for (const n of nodes) {
      if (n.isThirdPlace || n.state !== 'in_progress') continue;
      const pa = byKey.get(`${n.bracketKey}:a`);
      const pb = byKey.get(`${n.bracketKey}:b`);
      if (!pa || !pb) continue;
      // 名前を出す1回戦だけ枠下にキャプションを出す（2回戦以降は線だけなので省略）
      if (pa.roundNo > 1) continue;
      const low = pa.y >= pb.y ? pa : pb;
      out.push({ x: low.x, y: low.y + geo.pillH, label: n.boardName ? t.bracket.onBoard(n.boardName) : t.state.in_progress });
    }
    return out;
  }, [layout, nodes, geo]);

  const stageStyle: React.CSSProperties = {
    width: stageW,
    height: stageH,
    transform: scale !== 1 ? `scale(${scale})` : undefined,
    transformOrigin: 'top left',
  };

  return (
    <div className={cx(bleed ? 'bk-bleed' : 'w-full')}>
      <div ref={scrollRef} className="overflow-hidden" style={{ height: scale !== 1 ? stageH * scale : stageH }}>
        <div className="relative" style={stageStyle}>
          {/* 勝ち上がりの線（SVG 1枚） */}
          <svg
            className="pointer-events-none absolute"
            style={{ left: 0, top: 0, width: layout.width, height: layout.height, overflow: 'visible' }}
            aria-hidden
          >
            {segs.map((s, i) => (
              <path key={i} d={s.d} fill="none" stroke={s.stroke} strokeWidth={s.w} strokeLinejoin="round" strokeLinecap="round" />
            ))}
          </svg>

          {/* 出場者ピル：名前は1回戦だけ。2回戦以降は赤い線を辿れば勝ち上がりが分かる（スッキリ・スマホ節約） */}
          {layout.pills.map((p) => {
            if (p.roundNo > 1) return null;
            const node = byMatch.get(p.matchKey);
            if (!node) return null;
            return (
              <Pill
                key={`${p.matchKey}:${p.slot}`}
                node={node}
                slot={p.slot}
                x={p.x}
                y={p.y}
                w={p.w}
                h={p.h}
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
              style={{ left: c.x + 2, top: c.y + 1, width: geo.pillW }}
            >
              <span className="animate-live size-1.5 rounded-full" style={{ backgroundColor: 'var(--live-solid)' }} aria-hidden />
              {c.label}
            </span>
          ))}

          {/* 優勝（主役パネル。確定時はターコイズのグラデで強調＝大会完了の特別扱い） */}
          {layout.champion &&
            (() => {
              const cxc = layout.champion.x + layout.champion.w / 2;
              const cyc = layout.champion.y + layout.champion.h / 2;
              const big = mode === 'symmetric';
              const W = big ? layout.champion.w + geo.colGap : layout.champion.w;
              const H = big ? 128 : 52;
              const decided = championName != null;
              const ink = decided ? 'var(--accent-contrast)' : 'var(--text-muted)';
              return (
                <div
                  className={cx('absolute z-[2] flex flex-col items-center justify-center rounded-[14px] px-2 text-center', big ? 'gap-1' : 'gap-0.5')}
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
                  <span className={cx('clip font-bold', big ? 'text-[17px]' : 'text-[13px]')} style={{ color: ink, maxWidth: W - 16 }}>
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
          <div className="relative max-w-[360px]" style={{ height: geo.pillH * 2 + geo.inGap }}>
            <Pill node={third} slot="a" x={0} y={0} w={geo.pillW} h={geo.pillH} myTeamId={myTeamId} feederRef={feederRef} onSelect={() => setSel(third)} fullWidth />
            <Pill node={third} slot="b" x={0} y={geo.pillH + geo.inGap} w={geo.pillW} h={geo.pillH} myTeamId={myTeamId} feederRef={feederRef} onSelect={() => setSel(third)} fullWidth />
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
  w,
  h,
  myTeamId,
  feederRef,
  onSelect,
  fullWidth = false,
}: {
  node: BracketNode;
  slot: Slot;
  x: number;
  y: number;
  w: number;
  h: number;
  myTeamId: string | null;
  feederRef: Map<string, string>;
  onSelect: () => void;
  fullWidth?: boolean;
}) {
  const teamId = slot === 'a' ? node.teamAId : node.teamBId;
  const name = slot === 'a' ? node.teamA : node.teamB;
  const seed = slot === 'a' ? node.seedA : node.seedB;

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
      className={cx('flex items-center gap-1.5 rounded-[7px] border bg-surface px-2.5 text-left', fullWidth ? 'relative w-full' : 'absolute')}
      style={{
        ...(fullWidth ? {} : { left: x, top: y, width: w }),
        height: h,
        borderColor,
        borderWidth: bright || live ? 2 : 1,
      }}
    >
      {seed && <span className="tnum shrink-0 text-[10px] text-muted">{seed}</span>}
      <span className={cx('clip min-w-0 flex-1 text-[12px]', bright && 'font-semibold')} style={{ color: textColor }}>
        {content}
      </span>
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
