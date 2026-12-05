'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Score } from '@/components/ui/score';
import { StateLabel } from '@/components/ui/match-state';
import { t } from '@/lib/messages';
import {} from '@/lib/demo';
import { useSnapshot } from '@/lib/use-snapshot';

export default function MePage() {
  const snap = useSnapshot();
  const myId = snap.myTeamId;
  const all = [...snap.matches, ...snap.bracket];
  const mine = all.filter((m) => m.teamAId === myId || m.teamBId === myId);
  const next = mine.find((m) => m.state === 'called' || m.state === 'in_progress') ?? mine.find((m) => m.state === 'pending');
  const done = mine.filter((m) => m.state === 'completed');

  return (
    <div className="flex flex-col gap-7">
      <section>
        <p className="text-[13px] text-muted">あなたのチーム</p>
        <h1 className="mt-0.5 text-[24px] font-semibold text-fg">{snap.teamName(myId)}</h1>
      </section>

      <section>
        <h2 className="mb-1 text-[13px] font-medium text-muted">{t.top.nextMatch}</h2>
        {next ? (
          <div className="border-y border-line-subtle py-4">
            <div className="flex items-center justify-between gap-2">
              <span className="tnum text-[12px] text-muted">
                第{next.seqNo}試合{next.groupName ? `・${next.groupName}組` : `・${next.roundLabel}`}
                {next.boardName && `・${next.boardName}`}
              </span>
              <StateLabel state={next.state} />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="clip text-[17px] font-medium text-fg">
                {next.teamAId === myId ? next.teamB : next.teamA}
              </span>
              <Score a={next.legsA} b={next.legsB} />
            </div>
            {(next.state === 'called' || next.state === 'in_progress') && (
              <Link href={{ pathname: '/t/report/', query: { s: snap.slug, m: next.id } }} className="mt-4 block">
                <Button variant="primary" size="lg" className="w-full">
                  {next.state === 'called' ? t.top.start : t.top.report}
                </Button>
              </Link>
            )}
          </div>
        ) : (
          <p className="text-[15px] text-muted">{t.top.noNext}</p>
        )}
      </section>

      {done.length > 0 && (
        <section>
          <h2 className="mb-1 text-[13px] font-medium text-muted">これまでの結果</h2>
          <ul className="divide-y divide-line-subtle border-y border-line-subtle">
            {done.map((m) => {
              const win = m.winnerTeamId === myId;
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 py-3 text-[15px]">
                  <span className="clip min-w-0 flex-1 text-muted">
                    vs {m.teamAId === myId ? m.teamB : m.teamA}
                  </span>
                  <Score a={m.teamAId === myId ? m.legsA : m.legsB} b={m.teamAId === myId ? m.legsB : m.legsA} />
                  <span className={win ? 'font-semibold text-fg' : 'text-muted'}>{win ? '勝' : '負'}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
