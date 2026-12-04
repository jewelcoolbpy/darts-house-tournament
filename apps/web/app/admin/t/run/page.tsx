'use client';

import { Button } from '@/components/ui/button';
import { Score } from '@/components/ui/score';
import { StateLabel } from '@/components/ui/match-state';
import { getSnapshot } from '@/lib/demo';
import { t } from '@/lib/messages';

export default function RunPage() {
  const snap = getSnapshot();
  const busy = new Set<string>();
  for (const m of snap.matches) {
    if (m.state === 'in_progress' || m.state === 'called') {
      if (m.teamAId) busy.add(m.teamAId);
      if (m.teamBId) busy.add(m.teamBId);
    }
  }
  const queue = snap.matches.filter((m) => m.state === 'pending').slice(0, 10);
  const recent = snap.matches.filter((m) => m.state === 'completed').slice(-6).reverse();

  return (
    <div className="flex flex-col gap-7">
      <h1 className="text-[20px] font-semibold text-fg">{t.admin.dashboard.title}</h1>

      {/* 台の状態（PCは横並び） */}
      <section>
        <h2 className="mb-2 text-[13px] font-medium text-muted">{t.admin.dashboard.boards}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {snap.boards.map((b) => (
            <div key={b.id} className="border border-line-subtle p-4">
              <div className="flex items-center justify-between">
                <span className="tnum text-[20px] font-semibold text-fg">{b.name}</span>
                {b.current ? <StateLabel state={b.current.state} /> : <span className="text-[13px] text-muted">{t.admin.dashboard.empty}</span>}
              </div>
              {b.current ? (
                <div className="mt-2">
                  <p className="clip text-[15px] text-fg">
                    {b.current.teamA} <span className="text-muted">vs</span> {b.current.teamB}
                  </p>
                  <p className="tnum mt-0.5 text-[12px] text-muted">{t.admin.dashboard.elapsed(b.elapsedMin ?? 0)}</p>
                </div>
              ) : (
                <Button variant="secondary" className="mt-3 w-full">
                  {t.admin.dashboard.callNext}
                </Button>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-7 lg:grid-cols-2">
        {/* 待機キュー */}
        <section>
          <h2 className="mb-1 text-[13px] font-medium text-muted">{t.admin.dashboard.queue}</h2>
          <ul className="divide-y divide-line-subtle border-y border-line-subtle">
            {queue.map((m) => {
              const blockedTeam = m.teamAId && busy.has(m.teamAId) ? m.teamA : m.teamBId && busy.has(m.teamBId) ? m.teamB : null;
              return (
                <li key={m.id} className="flex items-center gap-3 py-2.5">
                  <span className="tnum w-12 text-[12px] text-muted">{m.groupName}組</span>
                  <span className="clip min-w-0 flex-1 text-[15px] text-fg">
                    {m.teamA} <span className="text-muted">vs</span> {m.teamB}
                  </span>
                  {blockedTeam ? (
                    <span className="text-[12px] text-muted">{t.admin.dashboard.blockedBusy(blockedTeam)}</span>
                  ) : (
                    <Button variant="secondary">{t.admin.dashboard.callNext}</Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* 最近の結果 */}
        <section>
          <h2 className="mb-1 text-[13px] font-medium text-muted">{t.admin.dashboard.recent}</h2>
          <ul className="divide-y divide-line-subtle border-y border-line-subtle">
            {recent.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <span className="clip min-w-0 flex-1 text-[15px] text-fg">
                  {m.teamA} <span className="text-muted">vs</span> {m.teamB}
                </span>
                <Score a={m.legsA} b={m.legsB} />
                <span className="flex gap-1">
                  <Button variant="ghost" className="min-h-[36px] px-2 text-[13px]">{t.admin.dashboard.correct}</Button>
                  <Button variant="ghost" className="min-h-[36px] px-2 text-[13px]">{t.admin.dashboard.cancel}</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
