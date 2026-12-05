'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import { layoutBracket, type BracketLayoutMatch } from '@darts/domain';

import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { cx } from '@/lib/cx';
import type { BracketNode } from '@/lib/demo';
import { t } from '@/lib/messages';

const BOX_W = 148;
const BOX_H = 56;
const COL_GAP = 28;
const ROW_GAP = 12;
const HEAD_H = 30;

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
}: {
  nodes: readonly BracketNode[];
  myTeamId: string | null;
  slug: string;
  orientation?: Orientation;
  maxScale?: number;
}) {
  const wide = useWide();
  const mode: 'horizontal' | 'symmetric' =
    orientation === 'responsive' ? (wide ? 'symmetric' : 'horizontal') : orientation;

  const third = nodes.find((n) => n.isThirdPlace) ?? null;

  const { layout, byKey, feederRef, finalKey } = useMemo(() => {
    const main = nodes.filter((n) => !n.isThirdPlace);
    const input: BracketLayoutMatch[] = main.map((n) => ({
      key: n.bracketKey,
      roundNo: n.roundNo,
      posInRound: n.posInRound,
      nextMatchKey: n.nextMatchKey,
      nextSlot: n.nextSlot,
      isThirdPlace: false,
      decided: n.decided,
    }));
    const layout = layoutBracket(input, {
      orientation: mode,
      boxW: BOX_W,
      boxH: BOX_H,
      colGap: COL_GAP,
      rowGap: ROW_GAP,
    });
    const byKey = new Map(main.map((n) => [n.bracketKey, n]));
    const feederRef = new Map<string, string>();
    for (const n of main) {
      if (n.nextMatchKey && n.nextSlot) {
        feederRef.set(`${n.nextMatchKey}:${n.nextSlot}`, t.bracket.winnerOf(`${n.roundLabel}${n.posInRound + 1}`));
      }
    }
    const maxRound = Math.max(...main.map((n) => n.roundNo));
    const finalKey = main.find((n) => n.roundNo === maxRound)?.bracketKey ?? null;
    return { layout, byKey, feederRef, finalKey };
  }, [nodes, mode]);

  const headings = useMemo(() => {
    const seen = new Map<string, { x: number; label: string }>();
    for (const b of layout.boxes) {
      const node = byKey.get(b.key);
      if (!node) continue;
      const k = `${b.roundNo}:${b.side}`;
      if (!seen.has(k)) seen.set(k, { x: b.x, label: node.roundLabel });
    }
    const arr = [...seen.values()];
    if (layout.champion && mode === 'horizontal') arr.push({ x: layout.champion.x, label: t.bracket.champion });
    return arr;
  }, [layout, byKey, mode]);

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
    for (const b of layout.boxes) {
      const n = byKey.get(b.key);
      if (!n) continue;
      if (n.teamAId === myTeamId || n.teamBId === myTeamId) {
        if (!best || b.roundNo > best.r) best = { x: b.x, r: b.roundNo };
      }
    }
    if (best) el.scrollLeft = Math.max(0, best.x - 24);
  }, [mode, fit, myTeamId, layout, byKey]);

  const [sel, setSel] = useState<BracketNode | null>(null);

  // 線は 罫線→アクセント→自分 の順に重ねる
  const orderedLines = useMemo(() => {
    const rank = (ln: (typeof layout.lines)[number]) => {
      const from = byKey.get(ln.fromKey);
      const mine = !!from && from.winnerTeamId != null && from.winnerTeamId === myTeamId;
      return mine ? 2 : ln.accent ? 1 : 0;
    };
    return [...layout.lines].sort((a, b) => rank(a) - rank(b));
  }, [layout, byKey, myTeamId]);

  const finalNode = finalKey ? (byKey.get(finalKey) ?? null) : null;
  const championTeam = finalNode?.winnerTeamId ?? null;
  const championName =
    championTeam == null ? null : championTeam === finalNode?.teamAId ? finalNode.teamA : finalNode?.teamB ?? null;
  const champIsMine = championTeam != null && championTeam === myTeamId;

  const stageStyle: React.CSSProperties = {
    width: stageW,
    height: stageH,
    transform: scale !== 1 ? `scale(${scale})` : undefined,
    transformOrigin: 'top left',
  };

  const scrollable = mode === 'horizontal' && !fit;

  return (
    <div className="bk-bleed">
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
        style={{
          scrollSnapType: scrollable ? 'x proximity' : undefined,
          height: scale !== 1 ? stageH * scale : stageH,
        }}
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
              style={{ left: h.x, top: 0, width: BOX_W, height: HEAD_H, scrollSnapAlign: scrollable ? 'start' : undefined }}
            >
              {h.label}
            </div>
          ))}

          {/* 線（SVG 1枚） */}
          <svg
            className="pointer-events-none absolute"
            style={{ left: 0, top: HEAD_H, width: layout.width, height: layout.height, overflow: 'visible' }}
            aria-hidden
          >
            {orderedLines.map((ln, i) => {
              const from = byKey.get(ln.fromKey);
              const mine = !!from && from.winnerTeamId != null && from.winnerTeamId === myTeamId;
              const stroke = mine ? 'var(--accent-text)' : ln.accent ? 'var(--accent-solid)' : 'var(--border)';
              const d = ln.points.map((p, idx) => `${idx ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
              return <path key={i} d={d} fill="none" stroke={stroke} strokeWidth={mine || ln.accent ? 2 : 1} />;
            })}
          </svg>

          {/* 試合の枠 */}
          {layout.boxes.map((b) => {
            const node = byKey.get(b.key);
            if (!node) return null;
            return (
              <MatchBox
                key={b.key}
                node={node}
                x={b.x}
                y={b.y + HEAD_H}
                myTeamId={myTeamId}
                feederRef={feederRef}
                onSelect={() => setSel(node)}
              />
            );
          })}

          {/* 優勝 */}
          {layout.champion && (
            <div
              className="absolute border bg-surface"
              style={{
                left: layout.champion.x,
                top: layout.champion.y + HEAD_H,
                width: BOX_W,
                height: BOX_H,
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex h-full flex-col justify-center px-2">
                <span className="text-[10px] font-medium text-muted">{t.bracket.champion}</span>
                <span
                  className={cx('clip text-[13px]', championTeam && 'font-semibold')}
                  style={{ color: champIsMine ? 'var(--accent-text)' : championTeam ? 'var(--text)' : 'var(--text-muted)' }}
                >
                  {championName ?? t.bracket.tbd}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3位決定戦（本体の下に別掲） */}
      {third && (
        <section className="mt-6">
          <h3 className="mb-2 text-[12px] font-medium text-muted">{third.roundLabel}</h3>
          <div className="max-w-[320px]">
            <MatchBox node={third} x={0} y={0} myTeamId={myTeamId} feederRef={feederRef} onSelect={() => setSel(third)} inline />
          </div>
        </section>
      )}

      {sel && <DetailSheet node={sel} myTeamId={myTeamId} slug={slug} onClose={() => setSel(null)} />}
    </div>
  );
}

function MatchBox({
  node,
  x,
  y,
  myTeamId,
  feederRef,
  onSelect,
  inline = false,
}: {
  node: BracketNode;
  x: number;
  y: number;
  myTeamId: string | null;
  feederRef: Map<string, string>;
  onSelect: () => void;
  inline?: boolean;
}) {
  const inProgress = node.state === 'in_progress';
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cx('text-left', inline ? 'relative block w-full' : 'absolute')}
      style={inline ? { height: BOX_H } : { left: x, top: y, width: BOX_W, height: BOX_H }}
    >
      <div
        className="h-full w-full border bg-surface"
        style={{
          borderColor: inProgress ? 'var(--live-solid)' : 'var(--border-subtle)',
          borderLeftWidth: inProgress ? 2 : 1,
        }}
      >
        <BoxRow node={node} slot="a" myTeamId={myTeamId} feederRef={feederRef} />
        <div className="border-t border-line-subtle" />
        <BoxRow node={node} slot="b" myTeamId={myTeamId} feederRef={feederRef} />
      </div>
      {inProgress && (
        <span className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-live-text">
          <span className="animate-live size-1.5 rounded-full" style={{ backgroundColor: 'var(--live-solid)' }} aria-hidden />
          {node.boardName ? t.bracket.onBoard(node.boardName) : t.state.in_progress}
        </span>
      )}
    </button>
  );
}

function BoxRow({
  node,
  slot,
  myTeamId,
  feederRef,
}: {
  node: BracketNode;
  slot: Slot;
  myTeamId: string | null;
  feederRef: Map<string, string>;
}) {
  const teamId = slot === 'a' ? node.teamAId : node.teamBId;
  const name = slot === 'a' ? node.teamA : node.teamB;
  const seed = slot === 'a' ? node.seedA : node.seedB;
  const legs = slot === 'a' ? node.legsA : node.legsB;

  const isWinner = node.winnerTeamId != null && node.winnerTeamId === teamId;
  const isLoser = node.winnerTeamId != null && !isWinner && teamId != null;
  const isMine = myTeamId != null && teamId === myTeamId;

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

  const color = isMine
    ? 'var(--accent-text)'
    : isWinner
      ? 'var(--text)'
      : isLoser || placeholder
        ? 'var(--text-muted)'
        : 'var(--text)';

  return (
    <div className="flex h-[27px] items-center justify-between gap-1.5 px-2">
      <span className="flex min-w-0 items-center gap-1">
        {seed && <span className="tnum shrink-0 text-[10px] text-muted">{seed}</span>}
        <span className={cx('clip text-[12px]', (isWinner || isMine) && 'font-semibold')} style={{ color }}>
          {content}
        </span>
      </span>
      {legs != null && (
        <span
          className="tnum shrink-0 text-[12px]"
          style={{ color: isMine ? 'var(--accent-text)' : isWinner ? 'var(--text)' : 'var(--text-muted)' }}
        >
          {legs}
        </span>
      )}
    </div>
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
