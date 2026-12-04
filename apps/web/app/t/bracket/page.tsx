'use client';

import { Score } from '@/components/darts/score';
import { t } from '@/lib/messages';
import { getDemoSnapshot } from '@/lib/demo';

export default function BracketPage() {
  const snap = getDemoSnapshot();
  const rounds = ['準決勝', '3位決定戦', '決勝'];
  const byRound = rounds
    .map((label) => ({ label, matches: snap.bracket.filter((m) => m.roundLabel === label) }))
    .filter((r) => r.matches.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold">{t.bracket.heading}</h1>

      {byRound.map((round) => (
        <section key={round.label}>
          <h2 className="text-muted-foreground mb-2 text-sm font-semibold">{round.label}</h2>
          <div className="flex flex-col gap-2">
            {round.matches.map((m) => (
              <div key={m.id} className="border-border bg-card rounded-xl border p-3">
                <div className="flex items-center justify-between">
                  <TeamLine name={m.teamAName} tbd={m.teamAId === null} win={m.winnerTeamId !== null && m.winnerTeamId === m.teamAId} lose={m.winnerTeamId !== null && m.winnerTeamId !== m.teamAId && m.teamAId !== null} />
                  <Score a={m.legsA} b={m.legsB} />
                </div>
                <div className="border-border my-2 border-t" />
                <div className="flex items-center justify-between">
                  <TeamLine name={m.teamBName} tbd={m.teamBId === null} win={m.winnerTeamId !== null && m.winnerTeamId === m.teamBId} lose={m.winnerTeamId !== null && m.winnerTeamId !== m.teamBId && m.teamBId !== null} />
                  {m.status === 'in_progress' && (
                    <span className="text-xs font-bold" style={{ color: 'var(--st-progress)' }}>
                      {t.live.now}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function TeamLine({ name, tbd, win, lose }: { name: string; tbd: boolean; win: boolean; lose: boolean }) {
  return (
    <span
      className="flex items-center gap-2 text-sm font-medium"
      style={{
        color: tbd || lose ? 'var(--muted-foreground)' : undefined,
        opacity: lose ? 0.6 : 1,
      }}
    >
      {win && <span aria-label="勝者" style={{ color: 'var(--st-completed)' }}>勝</span>}
      {tbd ? t.bracket.tbd : name}
    </span>
  );
}
