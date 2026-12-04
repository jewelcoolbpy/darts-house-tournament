import { getSnapshot } from '@/lib/demo';
import { t } from '@/lib/messages';

// P-09 掲示モード（店内TV・1920×1080）。遠くから読めるよう本文28px以上。下部ナビなし
export default function ScreenPage() {
  const snap = getSnapshot();
  const group = snap.groups[0];
  const nextUp = snap.matches.filter((m) => m.state === 'called' || m.state === 'pending').slice(0, 6);

  return (
    <div className="min-h-dvh bg-canvas px-10 py-8 text-fg">
      <div className="flex items-baseline justify-between border-b border-line pb-4">
        <h1 className="text-[40px] font-semibold">{snap.tournamentName}</h1>
        <span className="text-[28px] text-live-text">{snap.statusLabel}</span>
      </div>

      <div className="mt-8 grid grid-cols-[1.1fr_1fr] gap-10">
        {/* 左：ボードの状況 */}
        <section>
          <h2 className="mb-4 text-[24px] font-medium text-muted">{t.screen.boards}</h2>
          <ul className="divide-y divide-line-subtle border-y border-line-subtle">
            {snap.boards.map((b) => (
              <li key={b.id} className="flex items-center gap-6 py-5">
                <span className="tnum w-16 text-[48px] font-semibold text-accent-text">{b.name.replace('番台', '')}</span>
                {b.current ? (
                  <span className="min-w-0 flex-1">
                    <span className="clip block text-[32px]">
                      {b.current.teamA} <span className="text-muted">vs</span> {b.current.teamB}
                    </span>
                    <span className="tnum text-[24px] text-live-text">{t.state.in_progress}・{b.elapsedMin}分</span>
                  </span>
                ) : (
                  <span className="text-[28px] text-muted">空き</span>
                )}
              </li>
            ))}
          </ul>

          <h2 className="mt-8 mb-4 text-[24px] font-medium text-muted">{t.screen.nextUp}</h2>
          <ul className="divide-y divide-line-subtle border-y border-line-subtle">
            {nextUp.map((m) => (
              <li key={m.id} className="flex items-center gap-6 py-4 text-[28px]">
                <span className="tnum w-24 text-muted">{m.plannedAt}</span>
                <span className="clip flex-1">
                  {m.teamA} <span className="text-muted">vs</span> {m.teamB}
                </span>
                <span className="tnum text-muted">{m.groupName}組</span>
              </li>
            ))}
          </ul>
        </section>

        {/* 右：順位（A組） */}
        {group && (
          <section>
            <h2 className="mb-4 text-[24px] font-medium text-muted">{group.name}組 {t.screen.standings}</h2>
            <table className="w-full border-y border-line-subtle text-[28px]">
              <thead>
                <tr className="text-[20px] text-muted">
                  <th className="py-2 text-left font-medium">順位</th>
                  <th className="py-2 text-left font-medium">チーム</th>
                  <th className="tnum py-2 text-right font-medium">勝</th>
                  <th className="tnum py-2 text-right font-medium">負</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {group.standings.slice(0, 7).map((row, i) => (
                  <tr key={row.teamId}>
                    <td className="tnum py-3 font-semibold">
                      {row.rank}
                      {i < 2 && <span className="ml-2 text-[20px] text-accent-text">{t.groups.advance}</span>}
                    </td>
                    <td className="clip max-w-[280px] py-3">{snap.teamName(row.teamId)}</td>
                    <td className="tnum py-3 text-right font-semibold">{row.wins}</td>
                    <td className="tnum py-3 text-right text-muted">{row.losses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  );
}
