'use client';

import { Suspense, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { Toast } from '@/components/ui/toast';
import { cx } from '@/lib/cx';
import { t } from '@/lib/messages';
import { getSnapshot, type Match } from '@/lib/demo';

function presets(legsToWin: number): [number, number][] {
  // 左が上段チーム。上段勝ち（2-0, 2-1）→ 下段勝ち（1-2, 0-2）の順（設計書10.5）
  const out: [number, number][] = [];
  for (let loser = 0; loser < legsToWin; loser++) out.push([legsToWin, loser]);
  for (let aScore = legsToWin - 1; aScore >= 0; aScore--) out.push([aScore, legsToWin]);
  return out;
}

function ReportInner() {
  const snap = getSnapshot();
  const matchId = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('m') : null;
  const all = useMemo(() => [...snap.matches, ...snap.bracket], [snap]);
  const match: Match =
    all.find((m) => m.id === matchId) ??
    all.find((m) => (m.teamAId === snap.myTeamId || m.teamBId === snap.myTeamId) && m.state !== 'completed') ??
    all[0]!;

  const [pick, setPick] = useState<[number, number] | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const options = presets(snap.legsToWin);
  const winnerName = pick ? (pick[0] > pick[1] ? match.teamA : match.teamB) : '';

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[20px] font-semibold text-fg">{t.report.title}</h1>

      <section className="border-y border-line-subtle py-4">
        <p className="tnum text-[12px] text-muted">
          第{match.seqNo}試合{match.boardName ? `・${match.boardName}` : ''}
        </p>
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="clip flex-1 text-[17px] font-medium text-fg">{match.teamA}</span>
          <span className="text-[13px] text-muted">vs</span>
          <span className="clip flex-1 text-right text-[17px] font-medium text-fg">{match.teamB}</span>
        </div>
      </section>

      <section>
        <p className="mb-3 text-[15px] text-muted">{t.report.pick}</p>
        <div className="grid grid-cols-2 gap-3">
          {options.map(([a, b]) => {
            const selected = pick?.[0] === a && pick?.[1] === b;
            return (
              <button
                key={`${a}-${b}`}
                onClick={() => setPick([a, b])}
                className={cx(
                  'tnum flex min-h-[64px] items-center justify-center rounded-[var(--radius-sm)] border text-[24px] font-semibold transition-colors duration-[120ms]',
                  selected ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-fg hover:bg-control',
                )}
                aria-pressed={selected}
              >
                {a} <span className="mx-1 font-normal opacity-60">-</span> {b}
              </button>
            );
          })}
        </div>
      </section>

      {/* 確認ポップアップ（背景タップで閉じない） */}
      <Sheet open={pick !== null && !submitted} onClose={() => setPick(null)} dismissable={false} labelledBy="confirm-h">
        <h2 id="confirm-h" className="text-center text-[17px] font-semibold text-fg">
          {t.report.confirmTitle}
        </h2>
        <p className="tnum mt-0.5 text-center text-[12px] text-muted">
          第{match.seqNo}試合{match.boardName ? `・${match.boardName}` : ''}
        </p>
        <div className="my-5 flex items-center justify-center gap-4 text-center">
          <span className="clip flex-1 text-[15px] font-medium text-fg">{match.teamA}</span>
          <span className="tnum text-[48px] font-semibold text-fg">
            {pick?.[0]} <span className="font-normal text-muted">-</span> {pick?.[1]}
          </span>
          <span className="clip flex-1 text-[15px] font-medium text-fg">{match.teamB}</span>
        </div>
        <p className="mb-4 text-center text-[15px]">
          <span className="font-semibold text-fg">{winnerName}</span>
          <span className="text-muted"> の{t.report.win}</span>
        </p>
        <p className="mb-5 text-center text-[13px] text-muted">{t.report.confirmQ}</p>
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => setPick(null)}>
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

export default function ReportPage() {
  return (
    <Suspense fallback={null}>
      <ReportInner />
    </Suspense>
  );
}
