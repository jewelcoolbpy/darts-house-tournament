'use client';

import Link from 'next/link';
import { BarChart3, Layers, Target } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { StateLabel } from '@/components/ui/match-state';
import { cx } from '@/lib/cx';
import { t } from '@/lib/messages';
import { useSnapshot } from '@/lib/use-snapshot';

// デモ用のゲームフォーマット表示（A7 の例に沿う。実データ接続時に差し替え）
function formatLabel(phase: 'group' | 'knockout', legsToWin: number): { games: string; legs: string } {
  return {
    games: phase === 'knockout' ? '701 / CRICKET / Choice' : '501 / CRICKET / 501',
    legs: `${legsToWin}LEG先取`,
  };
}

export default function MePage() {
  const snap = useSnapshot();
  const myId = snap.myTeamId;
  const all = [...snap.matches, ...snap.bracket];
  const mine = all.filter((m) => m.teamAId === myId || m.teamBId === myId);
  const next = mine.find((m) => m.state === 'called' || m.state === 'in_progress') ?? mine.find((m) => m.state === 'pending');
  const done = mine.filter((m) => m.state === 'completed');
  const opp = next ? (next.teamAId === myId ? next.teamB : next.teamA) : '';
  const fmt = next ? formatLabel(next.phase, snap.legsToWin) : null;

  return (
    <div className="flex flex-col gap-6">
      <section>
        <p className="text-[13px] text-muted">あなたのチーム</p>
        <h1 className="mt-0.5 text-[24px] font-semibold text-fg">{snap.teamName(myId)}</h1>
      </section>

      {/* 次の試合（白いカード） */}
      {next ? (
        <section className="rounded-[var(--radius-card-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-[0.12em] text-accent-text">NEXT MATCH</span>
            <span className="h-px flex-1 bg-line-subtle" aria-hidden />
          </div>
          <p className="text-[15px] font-semibold text-fg">{t.top.nextMatch}</p>

          <div className="mt-3 rounded-[var(--radius-card)] border border-line-subtle p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-[var(--radius-round)] bg-accent px-3 py-1 text-[12px] font-bold whitespace-nowrap text-accent-fg">
                第{next.seqNo}試合
              </span>
              <span className="tnum truncate text-[12px] text-muted">
                第{next.seqNo}試合・{next.groupName ? `${next.groupName}組` : next.roundLabel}
                {next.boardName ? `｜${next.boardName}` : ''}
              </span>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="clip text-[24px] font-semibold text-fg">{opp}</span>
              <StateLabel state={next.state} />
            </div>

            {fmt && (
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
                <span className="flex items-center gap-1.5">
                  <Target size={16} strokeWidth={1.9} className="text-accent-text" aria-hidden /> {fmt.games}
                </span>
                <span className="flex items-center gap-1.5">
                  <Layers size={16} strokeWidth={1.9} className="text-accent-text" aria-hidden /> {fmt.legs}
                </span>
              </div>
            )}

            {(next.state === 'called' || next.state === 'in_progress') && (
              <Link href={{ pathname: '/t/report/', query: { s: snap.slug, m: next.id } }} className="mt-4 block">
                <Button variant="primary" size="lg" className="w-full">
                  {next.state === 'called' ? t.top.start : t.top.report}
                </Button>
              </Link>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-[var(--radius-card-lg)] bg-surface p-5 shadow-[var(--shadow-card)]">
          <p className="text-[15px] text-muted">{t.top.noNext}</p>
        </section>
      )}

      {/* 終了した試合（白いカード） */}
      {done.length > 0 && (
        <section className="rounded-[var(--radius-card-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
          <h2 className="mb-1 flex items-center gap-1.5 text-[14px] font-semibold text-fg">
            <BarChart3 size={16} strokeWidth={2} className="text-accent-text" aria-hidden />
            終了した試合
          </h2>
          <ul className="divide-y divide-line-subtle">
            {done.map((m) => {
              const win = m.winnerTeamId === myId;
              const a = m.teamAId === myId ? m.legsA : m.legsB;
              const bb = m.teamAId === myId ? m.legsB : m.legsA;
              return (
                <li key={m.id} className="flex items-center gap-3 py-3 text-[15px]">
                  <span className="clip min-w-0 flex-1 text-fg">
                    <span className="text-muted">vs </span>
                    {m.teamAId === myId ? m.teamB : m.teamA}
                  </span>
                  <span className="tnum text-[15px] font-semibold text-fg">
                    {a} - {bb}
                  </span>
                  <span
                    className={cx(
                      'rounded-[var(--radius-round)] px-2.5 py-0.5 text-[12px] font-bold',
                      win ? 'bg-accent-surface text-accent-text' : 'bg-surface-2 text-muted',
                    )}
                  >
                    {win ? '勝' : '負'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
