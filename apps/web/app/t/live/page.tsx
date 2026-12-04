'use client';

import { StatusBadge } from '@/components/darts/status-badge';
import { Score } from '@/components/darts/score';
import { t } from '@/lib/messages';
import { getDemoSnapshot } from '@/lib/demo';

export default function LivePage() {
  const snap = getDemoSnapshot();
  const queue = snap.matches.filter((m) => m.status === 'called' || m.status === 'pending').slice(0, 5);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold">{t.live.heading}</h1>

      <section className="grid grid-cols-1 gap-3">
        {snap.boards.map((board) => (
          <div key={board.name} className="border-border bg-card rounded-xl border p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{board.name}</span>
              {board.current ? <StatusBadge status={board.current.status} /> : (
                <span className="text-muted-foreground text-sm">{t.live.empty}</span>
              )}
            </div>
            {board.current && (
              <div className="mt-3">
                <p className="tnum text-muted-foreground text-xs">第{board.current.seqNo}試合</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="font-medium">{board.current.teamAName}</span>
                  <Score a={board.current.legsA} b={board.current.legsB} />
                  <span className="font-medium">{board.current.teamBName}</span>
                </div>
              </div>
            )}
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-muted-foreground mb-2 text-sm font-semibold">{t.live.nextUp}</h2>
        <ul className="flex flex-col gap-2">
          {queue.map((m) => (
            <li key={m.id} className="border-border bg-card flex items-center justify-between rounded-lg border px-3 py-2.5">
              <span className="tnum text-muted-foreground w-10 text-xs">#{m.seqNo}</span>
              <span className="flex-1 truncate text-sm">
                {m.teamAName} <span className="text-muted-foreground">vs</span> {m.teamBName}
              </span>
              <StatusBadge status={m.status} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
