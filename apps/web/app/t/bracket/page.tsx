'use client';

import { useState } from 'react';

import { Segmented } from '@/components/ui/segmented';
import { Score } from '@/components/ui/score';
import { cx } from '@/lib/cx';
import { t } from '@/lib/messages';
import { getSnapshot, type Match } from '@/lib/demo';

const ORDER = ['準々決勝', '準決勝', '3位決定戦', '決勝'];

export default function BracketPage() {
  const snap = getSnapshot();
  const [view, setView] = useState<'bracket' | 'list'>('bracket');
  const rounds = ORDER.map((label) => ({ label, matches: snap.bracket.filter((m) => m.roundLabel === label) })).filter(
    (r) => r.matches.length > 0,
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[20px] font-semibold text-fg">{t.bracket.title}</h1>
        <div className="w-40">
          <Segmented
            label="表示"
            value={view}
            onChange={setView}
            options={[
              { value: 'bracket', label: t.bracket.byRound },
              { value: 'list', label: t.bracket.list },
            ]}
          />
        </div>
      </div>

      {view === 'bracket' ? (
        <div className="-mx-4 overflow-x-auto px-4" style={{ scrollSnapType: 'x proximity' }} tabIndex={0} role="group" aria-label="トーナメント表（横スクロール）">
          <div className="flex gap-4">
            {rounds.map((round) => (
              <section key={round.label} className="w-[220px] shrink-0" style={{ scrollSnapAlign: 'start' }}>
                <h2 className="mb-2 text-[13px] font-medium text-muted">{round.label}</h2>
                <div className="flex flex-col gap-3">
                  {round.matches.map((m) => (
                    <BracketMatch key={m.id} m={m} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {rounds.map((round) => (
            <section key={round.label}>
              <h2 className="mb-1 text-[13px] font-medium text-muted">{round.label}</h2>
              <ul className="divide-y divide-line-subtle border-y border-line-subtle">
                {round.matches.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-3">
                    <TeamLine m={m} side="a" />
                    <Score a={m.legsA} b={m.legsB} />
                    <TeamLine m={m} side="b" align="right" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function BracketMatch({ m }: { m: Match }) {
  const advancing = m.winnerTeamId !== null;
  return (
    <div
      className={cx(
        'border px-3 py-2',
        advancing ? 'border-l-2' : 'border-line-subtle',
      )}
      style={advancing ? { borderColor: 'var(--border-subtle)', borderLeftColor: 'var(--accent-solid)' } : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <TeamRow m={m} side="a" />
        {m.legsA !== null && <span className="tnum text-[13px] text-muted">{m.legsA}</span>}
      </div>
      <div className="my-1.5 border-t border-line-subtle" />
      <div className="flex items-center justify-between gap-2">
        <TeamRow m={m} side="b" />
        {m.legsB !== null ? (
          <span className="tnum text-[13px] text-muted">{m.legsB}</span>
        ) : m.state === 'in_progress' ? (
          <span className="text-[11px] font-medium text-live-text">{t.state.in_progress}</span>
        ) : null}
      </div>
    </div>
  );
}

function TeamRow({ m, side }: { m: Match; side: 'a' | 'b' }) {
  const id = side === 'a' ? m.teamAId : m.teamBId;
  const name = side === 'a' ? m.teamA : m.teamB;
  const win = m.winnerTeamId !== null && m.winnerTeamId === id;
  const lose = m.winnerTeamId !== null && !win && id !== null;
  return (
    <span className={cx('clip text-[13px]', win ? 'font-semibold text-fg' : lose ? 'text-muted' : 'text-fg')}>
      {id === null ? t.bracket.tbd : name}
    </span>
  );
}

function TeamLine({ m, side, align }: { m: Match; side: 'a' | 'b'; align?: 'right' }) {
  return (
    <span className={cx('min-w-0 flex-1', align === 'right' && 'text-right')}>
      <TeamRow m={m} side={side} />
    </span>
  );
}
