'use client';

import Link from 'next/link';

import { StatusBadge } from '@/components/darts/status-badge';
import { Score } from '@/components/darts/score';
import { t } from '@/lib/messages';
import { getDemoSnapshot } from '@/lib/demo';

export default function MePage() {
  const snap = getDemoSnapshot();
  const myId = snap.myTeamId;
  const all = [...snap.matches, ...snap.bracket];
  const mine = all.filter((m) => m.teamAId === myId || m.teamBId === myId);
  const next = mine.find((m) => m.status === 'called' || m.status === 'in_progress')
    ?? mine.find((m) => m.status === 'pending');
  const done = mine.filter((m) => m.status === 'completed');

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold">{t.me.heading}</h1>

      <section className="rounded-xl p-4" style={{ backgroundColor: 'color-mix(in oklch, var(--darts-red) 14%, transparent)' }}>
        <p className="text-muted-foreground text-xs">あなたのチーム</p>
        <p className="mt-1 text-2xl font-bold">{snap.teamName(myId)}</p>
      </section>

      <section>
        <h2 className="text-muted-foreground mb-2 text-sm font-semibold">{t.me.next}</h2>
        {next ? (
          <div className="border-border bg-card rounded-xl border p-4">
            <div className="text-muted-foreground mb-2 flex items-center justify-between text-xs">
              <span className="tnum">
                第{next.seqNo}試合{next.groupName ? `・${next.groupName}組` : `・${next.roundLabel}`}
                {next.boardName && `・${next.boardName}`}
              </span>
              <StatusBadge status={next.status} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex-1 font-semibold">{next.teamAName}</span>
              <Score a={next.legsA} b={next.legsB} />
              <span className="flex-1 text-right font-semibold">{next.teamBName}</span>
            </div>
            {(next.status === 'called' || next.status === 'in_progress') && (
              <Link
                href={{ pathname: '/t/report/', query: { s: snap.slug, m: next.id } }}
                className="mt-4 flex min-h-[56px] items-center justify-center rounded-xl text-base font-bold"
                style={{ backgroundColor: 'var(--darts-red)', color: '#fff6f0' }}
              >
                {t.me.report}
              </Link>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t.me.noNext}</p>
        )}
      </section>

      {done.length > 0 && (
        <section>
          <h2 className="text-muted-foreground mb-2 text-sm font-semibold">これまでの結果</h2>
          <ul className="flex flex-col gap-2">
            {done.map((m) => {
              const win = m.winnerTeamId === myId;
              return (
                <li key={m.id} className="border-border bg-card flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm">
                  <span className="truncate">
                    vs {m.teamAId === myId ? m.teamBName : m.teamAName}
                  </span>
                  <span className="flex items-center gap-2">
                    <Score a={m.teamAId === myId ? m.legsA : m.legsB} b={m.teamAId === myId ? m.legsB : m.legsA} />
                    <span className="font-bold" style={{ color: win ? 'var(--st-completed)' : 'var(--muted-foreground)' }}>
                      {win ? '勝' : '負'}
                    </span>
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
