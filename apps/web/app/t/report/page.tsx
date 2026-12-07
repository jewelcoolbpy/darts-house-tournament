'use client';

import { Suspense, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { Toast } from '@/components/ui/toast';
import { cx } from '@/lib/cx';
import { t } from '@/lib/messages';
import { type Match } from '@/lib/demo';
import { useSnapshot } from '@/lib/use-snapshot';

type Side = 'a' | 'b';

function ReportInner() {
  const snap = useSnapshot();
  const matchId = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('m') : null;
  const all = useMemo(() => [...snap.matches, ...snap.bracket], [snap]);
  const match: Match =
    all.find((m) => m.id === matchId) ??
    all.find((m) => (m.teamAId === snap.myTeamId || m.teamBId === snap.myTeamId) && m.state !== 'completed') ??
    all[0]!;

  const isKo = match.phase === 'knockout';
  const legsToWin = snap.legsToWin;
  const maxLegs = legsToWin * 2 - 1;

  // ロビン＝LEGごとに取ったチームを選ぶ（2本先取）。決勝トーナメント＝勝者をタップするだけ（LEGなし）。
  const [legs, setLegs] = useState<(Side | null)[]>(() => Array(maxLegs).fill(null));
  const [koWinner, setKoWinner] = useState<Side | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  let aw = 0;
  let bw = 0;
  for (const l of legs) {
    if (l === 'a') aw += 1;
    else if (l === 'b') bw += 1;
  }

  const legEnabled = (idx: number): boolean => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < idx; i++) {
      if (legs[i] === 'a') a += 1;
      else if (legs[i] === 'b') b += 1;
    }
    return Math.max(a, b) < legsToWin;
  };

  const setLeg = (idx: number, side: Side) =>
    setLegs((prev) => {
      const next = [...prev];
      next[idx] = side;
      // 2本先取：決着済みより後のLEGは自動でグレーアウト（＝未選択に戻す）
      let a = 0;
      let b = 0;
      for (let i = 0; i < maxLegs; i++) {
        if (Math.max(a, b) >= legsToWin) {
          next[i] = null;
          continue;
        }
        if (next[i] === 'a') a += 1;
        else if (next[i] === 'b') b += 1;
      }
      return next;
    });

  const winnerSide: Side | null = isKo ? koWinner : aw >= legsToWin ? 'a' : bw >= legsToWin ? 'b' : null;
  const winnerName = winnerSide === 'a' ? match.teamA : winnerSide === 'b' ? match.teamB : '';
  const canSubmit = winnerSide !== null;
  const label = isKo ? match.roundLabel : `第${match.seqNo}試合`;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[20px] font-semibold text-fg">{t.report.title}</h1>

      <section className="border-y border-line-subtle py-4">
        <p className="tnum text-[12px] text-muted">
          {label}
          {match.boardName ? `・${match.boardName}` : ''}
        </p>
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="clip flex-1 text-[17px] font-medium text-fg">{match.teamA}</span>
          <span className="text-[13px] text-muted">vs</span>
          <span className="clip flex-1 text-right text-[17px] font-medium text-fg">{match.teamB}</span>
        </div>
      </section>

      {isKo ? (
        /* 決勝トーナメント：勝ったチームのラジオをタップするだけ（LEGなし） */
        <section role="radiogroup" aria-label={t.report.pickWinner}>
          <p className="mb-3 text-[15px] text-muted">{t.report.pickWinner}</p>
          <div className="grid gap-3">
            {(['a', 'b'] as const).map((side) => {
              const name = side === 'a' ? match.teamA : match.teamB;
              const selected = koWinner === side;
              return (
                <button
                  key={side}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setKoWinner(side)}
                  className={cx(
                    'flex min-h-[64px] w-full items-center gap-3 rounded-[var(--radius-card)] border px-4 py-3 text-left transition-colors duration-[120ms]',
                    selected ? 'border-accent bg-accent-surface' : 'border-line bg-surface hover:bg-control',
                  )}
                >
                  <span
                    className={cx(
                      'flex size-7 shrink-0 items-center justify-center rounded-full border-2',
                      selected ? 'border-accent' : 'border-line',
                    )}
                    aria-hidden
                  >
                    {selected && <span className="size-3.5 rounded-full" style={{ backgroundColor: 'var(--accent-solid)' }} />}
                  </span>
                  <span className="clip flex-1 text-[18px] font-semibold text-fg">{name}</span>
                  <span className={cx('text-[13px] font-medium', selected ? 'text-accent-text' : 'text-muted')}>{t.report.win}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        /* ロビン：LEGごとに取ったチームをラジオで選ぶ（2本先取） */
        <section>
          <p className="mb-3 text-[15px] text-muted">{t.report.pickLeg}</p>
          <div className="mb-1 flex items-center justify-between gap-2 px-1 text-[12px] text-muted">
            <span className="clip flex-1 text-left">{match.teamA}</span>
            <span className="clip flex-1 text-right">{match.teamB}</span>
          </div>
          <div className="divide-y divide-line-subtle border-y border-line-subtle">
            {Array.from({ length: maxLegs }, (_, i) => {
              const enabled = legEnabled(i);
              return (
                <div key={i} className={cx('flex items-center justify-between gap-2 py-2.5', !enabled && 'opacity-40')}>
                  <Radio
                    checked={legs[i] === 'a'}
                    disabled={!enabled}
                    onChange={() => setLeg(i, 'a')}
                    label={`${t.report.leg(i + 1)} ${match.teamA} の${t.report.win}`}
                  />
                  <span className="tnum text-[14px] font-medium text-fg">{t.report.leg(i + 1)}</span>
                  <Radio
                    checked={legs[i] === 'b'}
                    disabled={!enabled}
                    onChange={() => setLeg(i, 'b')}
                    label={`${t.report.leg(i + 1)} ${match.teamB} の${t.report.win}`}
                  />
                </div>
              );
            })}
          </div>
          <p className="tnum mt-3 text-center text-[15px] text-fg">
            {t.report.current} {aw} <span className="text-muted">-</span> {bw}
          </p>
        </section>
      )}

      <Button variant="primary" size="lg" className="w-full" disabled={!canSubmit} onClick={() => setConfirming(true)}>
        {t.report.toConfirm}
      </Button>

      {/* 確認ポップアップ（背景タップで閉じない） */}
      <Sheet open={confirming && !submitted} onClose={() => setConfirming(false)} dismissable={false} labelledBy="confirm-h">
        <h2 id="confirm-h" className="text-center text-[17px] font-semibold text-fg">
          {t.report.confirmTitle}
        </h2>
        <p className="tnum mt-0.5 text-center text-[12px] text-muted">
          {label}
          {match.boardName ? `・${match.boardName}` : ''}
        </p>
        <div className="my-5 flex items-center justify-center gap-4 text-center">
          <span className="clip flex-1 text-[15px] font-medium text-fg">{match.teamA}</span>
          {isKo ? (
            <span className="text-[20px] font-semibold text-muted">vs</span>
          ) : (
            <span className="tnum text-[48px] font-semibold text-fg">
              {aw} <span className="font-normal text-muted">-</span> {bw}
            </span>
          )}
          <span className="clip flex-1 text-[15px] font-medium text-fg">{match.teamB}</span>
        </div>
        <p className="mb-4 text-center text-[15px]">
          <span className="font-semibold text-fg">{winnerName}</span>
          <span className="text-muted"> の{t.report.win}</span>
        </p>
        <p className="mb-5 text-center text-[13px] text-muted">{t.report.confirmQ}</p>
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => setConfirming(false)}>
            {t.report.back}
          </Button>
          <Button variant="primary" size="lg" className="flex-[2]" onClick={() => setSubmitted(true)}>
            {t.report.submit}
          </Button>
        </div>
      </Sheet>

      {submitted && <Toast message={t.report.submitted} onDone={() => setSubmitted(false)} />}
    </div>
  );
}

function Radio({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="flex size-11 items-center justify-center rounded-full disabled:cursor-not-allowed"
    >
      <span
        className={cx('flex size-7 items-center justify-center rounded-full border-2', checked ? 'border-accent' : 'border-line')}
      >
        {checked && <span className="size-3.5 rounded-full" style={{ backgroundColor: 'var(--accent-solid)' }} aria-hidden />}
      </span>
    </button>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={null}>
      <ReportInner />
    </Suspense>
  );
}
