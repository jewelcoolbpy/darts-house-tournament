'use client';

import { Suspense, useMemo, useState } from 'react';

import { t } from '@/lib/messages';
import { getDemoSnapshot, type DemoMatch } from '@/lib/demo';

// 2LEG先取のスコア候補（左が上段チーム。設計書 10.5）
const PRESETS: [number, number][] = [
  [2, 0],
  [2, 1],
  [1, 2],
  [0, 2],
];

function ReportInner() {
  const snap = getDemoSnapshot();
  // ?m=<id> で対象試合を選ぶ。無ければ自分の次の試合
  const matchId = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('m') : null;
  const all = useMemo(() => [...snap.matches, ...snap.bracket], [snap]);
  const match: DemoMatch =
    all.find((m) => m.id === matchId) ??
    all.find((m) => (m.teamAId === snap.myTeamId || m.teamBId === snap.myTeamId) && m.status !== 'completed') ??
    all[0]!;

  const [pick, setPick] = useState<[number, number] | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const winnerName = pick ? (pick[0] > pick[1] ? match.teamAName : match.teamBName) : '';

  return (
    <div className="flex flex-col gap-5 pb-4">
      <h1 className="text-xl font-bold">{t.report.heading}</h1>

      <section className="border-border bg-card rounded-xl border p-4">
        <p className="tnum text-muted-foreground text-xs">
          第{match.seqNo}試合{match.boardName ? `・${match.boardName}` : ''}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2 text-center">
          <span className="flex-1 font-semibold">{match.teamAName}</span>
          <span className="text-muted-foreground text-sm">vs</span>
          <span className="flex-1 font-semibold">{match.teamBName}</span>
        </div>
      </section>

      <section>
        <p className="text-muted-foreground mb-2 text-sm">{t.report.pick}</p>
        <div className="grid grid-cols-2 gap-3">
          {PRESETS.map(([a, b]) => {
            const selected = pick?.[0] === a && pick?.[1] === b;
            return (
              <button
                key={`${a}-${b}`}
                onClick={() => setPick([a, b])}
                className="tnum flex min-h-[72px] items-center justify-center rounded-xl text-2xl font-extrabold"
                style={{
                  backgroundColor: selected ? 'var(--darts-red)' : 'var(--card)',
                  color: selected ? '#fff6f0' : 'var(--foreground)',
                  border: `1px solid ${selected ? 'var(--darts-red)' : 'var(--border)'}`,
                }}
              >
                {a} - {b}
              </button>
            );
          })}
        </div>
      </section>

      {/* 確認ポップアップ（設計書 10.5）。背景タップでは閉じない */}
      {pick && !submitted && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60">
          <div className="bg-card mx-auto w-full max-w-[480px] rounded-t-2xl p-5">
            <h2 className="text-center text-base font-bold">{t.report.confirmTitle}</h2>
            <p className="tnum text-muted-foreground mt-1 text-center text-xs">第{match.seqNo}試合{match.boardName ? `・${match.boardName}` : ''}</p>
            <div className="my-4 flex items-center justify-center gap-3 text-center">
              <span className="flex-1 font-semibold">{match.teamAName}</span>
              <span className="tnum text-3xl font-extrabold">
                {pick[0]} <span className="text-muted-foreground">-</span> {pick[1]}
              </span>
              <span className="flex-1 font-semibold">{match.teamBName}</span>
            </div>
            <p className="mb-4 text-center font-bold">
              {winnerName} <span style={{ color: 'var(--st-completed)' }}>{t.report.winner}</span>
            </p>
            <p className="text-muted-foreground mb-4 text-center text-sm">{t.report.confirmQ}</p>
            <div className="flex gap-3">
              <button
                onClick={() => setPick(null)}
                className="min-h-[56px] flex-1 rounded-xl font-bold"
                style={{ backgroundColor: 'var(--secondary)', color: 'var(--muted-foreground)' }}
              >
                {t.report.back}
              </button>
              <button
                onClick={() => setSubmitted(true)}
                className="min-h-[56px] flex-[2] rounded-xl text-base font-bold"
                style={{ backgroundColor: 'var(--darts-red)', color: '#fff6f0' }}
              >
                {t.report.submit}
              </button>
            </div>
          </div>
        </div>
      )}

      {submitted && (
        <p
          className="rounded-xl p-3 text-center text-sm font-semibold"
          style={{ backgroundColor: 'color-mix(in oklch, var(--st-completed) 18%, transparent)', color: 'var(--st-completed)' }}
          role="status"
        >
          {t.report.submitted}
        </p>
      )}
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
