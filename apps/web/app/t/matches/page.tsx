'use client';

import { useState } from 'react';

import { Segmented } from '@/components/ui/segmented';
import { Score } from '@/components/ui/score';
import { StateLabel } from '@/components/ui/match-state';
import { t } from '@/lib/messages';
import { getSnapshot, type Match, type MatchState } from '@/lib/demo';

const SECTIONS: { key: MatchState | 'upcoming'; label: string; states: MatchState[] }[] = [
  { key: 'in_progress', label: t.matches.in_progress, states: ['in_progress'] },
  { key: 'upcoming', label: t.matches.upcoming, states: ['called'] },
  { key: 'pending', label: t.matches.pending, states: ['pending'] },
  { key: 'completed', label: t.matches.completed, states: ['completed', 'walkover'] },
];

export default function MatchesPage() {
  const snap = getSnapshot();
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const all = [...snap.matches, ...snap.bracket];
  const list = scope === 'mine' ? all.filter((m) => m.teamAId === snap.myTeamId || m.teamBId === snap.myTeamId) : all;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[20px] font-semibold text-fg">{t.matches.title}</h1>
      <Segmented
        label="表示"
        value={scope}
        onChange={setScope}
        options={[
          { value: 'all', label: t.matches.all },
          { value: 'mine', label: t.matches.mine },
        ]}
      />

      {list.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-muted">{t.matches.none}</p>
      ) : (
        SECTIONS.map((sec) => {
          const rows = list.filter((m) => sec.states.includes(m.state));
          if (rows.length === 0) return null;
          return (
            <section key={sec.key}>
              <h2 className="mb-1 text-[13px] font-medium text-muted">
                {sec.label}
                <span className="tnum ml-1.5 text-[12px]">{rows.length}</span>
              </h2>
              <ul className="divide-y divide-line-subtle border-y border-line-subtle">
                {rows.map((m) => (
                  <Row key={m.id} m={m} mine={m.teamAId === snap.myTeamId || m.teamBId === snap.myTeamId} />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

function Row({ m, mine }: { m: Match; mine: boolean }) {
  return (
    <li className={mine ? 'bg-[var(--accent-bg)]' : undefined}>
      <div className="flex items-center gap-3 py-3">
        <span className="tnum w-14 text-[12px] text-muted">
          {m.groupName ? `${m.groupName}組` : m.roundLabel}
          {m.boardName && <span className="block">{m.boardName}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="clip block text-[15px] text-fg">
            {m.teamA} <span className="text-muted">vs</span> {m.teamB}
          </span>
        </span>
        {m.state === 'completed' ? <Score a={m.legsA} b={m.legsB} /> : <StateLabel state={m.state} />}
      </div>
    </li>
  );
}
