'use client';

import { useState } from 'react';

import { StatusBadge } from '@/components/darts/status-badge';
import { Score } from '@/components/darts/score';
import { t } from '@/lib/messages';
import { getDemoSnapshot } from '@/lib/demo';

export default function MatchesPage() {
  const snap = getDemoSnapshot();
  const [mineOnly, setMineOnly] = useState(false);
  const all = [...snap.matches, ...snap.bracket];
  const list = mineOnly
    ? all.filter((m) => m.teamAId === snap.myTeamId || m.teamBId === snap.myTeamId)
    : all;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">{t.matches.heading}</h1>

      <div className="flex gap-2">
        {[
          { key: false, label: t.matches.all },
          { key: true, label: t.matches.mine },
        ].map((f) => (
          <button
            key={String(f.key)}
            onClick={() => setMineOnly(f.key)}
            className="min-h-[var(--tap-min)] flex-1 rounded-lg px-3 text-sm font-semibold"
            style={{
              backgroundColor: mineOnly === f.key ? 'var(--darts-red)' : 'var(--card)',
              color: mineOnly === f.key ? '#fff6f0' : 'var(--muted-foreground)',
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">{t.matches.none}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((m) => {
            const mine = m.teamAId === snap.myTeamId || m.teamBId === snap.myTeamId;
            return (
              <li
                key={m.id}
                className="bg-card rounded-xl border p-3"
                style={{ borderColor: mine ? 'var(--darts-red)' : 'var(--border)' }}
              >
                <div className="text-muted-foreground mb-1.5 flex items-center justify-between text-xs">
                  <span className="tnum">
                    第{m.seqNo}試合・{m.groupName ? `${m.groupName}組` : m.roundLabel}
                    {m.boardName && `・${m.boardName}`}
                  </span>
                  <StatusBadge status={m.status} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex-1 text-sm font-medium">{m.teamAName}</span>
                  <Score a={m.legsA} b={m.legsB} />
                  <span className="flex-1 text-right text-sm font-medium">{m.teamBName}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
