'use client';

import { Score } from '@/components/ui/score';
import { StateLabel } from '@/components/ui/match-state';
import { t } from '@/lib/messages';
import { getSnapshot } from '@/lib/demo';

export default function LivePage() {
  const snap = getSnapshot();
  const queue = snap.matches.filter((m) => m.state === 'called' || m.state === 'pending').slice(0, 8);

  return (
    <div className="flex flex-col gap-7">
      <h1 className="text-[20px] font-semibold text-fg">{t.screen.live}</h1>

      <section>
        <h2 className="mb-1 text-[13px] font-medium text-muted">{t.screen.boards}</h2>
        <ul className="divide-y divide-line-subtle border-y border-line-subtle">
          {snap.boards.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-3.5">
              <span className="tnum w-10 text-[20px] font-semibold text-fg">{b.name.replace('番台', '')}</span>
              {b.current ? (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="clip block text-[15px] text-fg">
                      {b.current.teamA} <span className="text-muted">vs</span> {b.current.teamB}
                    </span>
                    <span className="tnum text-[12px] text-muted">第{b.current.seqNo}試合・経過 {b.elapsedMin}分</span>
                  </span>
                  <Score a={b.current.legsA} b={b.current.legsB} />
                </>
              ) : (
                <span className="flex-1 text-[13px] text-muted">空き</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-1 text-[13px] font-medium text-muted">{t.screen.nextUp}</h2>
        <ul className="divide-y divide-line-subtle border-y border-line-subtle">
          {queue.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-3">
              <span className="tnum w-14 text-[12px] text-muted">
                {m.plannedAt}
              </span>
              <span className="clip min-w-0 flex-1 text-[15px] text-fg">
                {m.teamA} <span className="text-muted">vs</span> {m.teamB}
              </span>
              <span className="tnum w-8 text-right text-[12px] text-muted">{m.groupName}組</span>
              <StateLabel state={m.state} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
