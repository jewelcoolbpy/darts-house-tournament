'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { StateLabel } from '@/components/ui/match-state';
import { t } from '@/lib/messages';
import { getSnapshot, type Match } from '@/lib/demo';

export default function TopPage() {
  const snap = getSnapshot();
  const myId = snap.myTeamId;
  const all = [...snap.matches, ...snap.bracket];
  const next = all.find(
    (m) => (m.teamAId === myId || m.teamBId === myId) && (m.state === 'called' || m.state === 'in_progress'),
  ) ?? all.find((m) => (m.teamAId === myId || m.teamBId === myId) && m.state === 'pending');

  // 「あと何試合」＝自分の次の試合より前の未消化
  const after = next
    ? all.filter((m) => m.state === 'pending' && (m.round ?? 99) < (next.round ?? 99)).length
    : 0;

  const opponent = next ? (next.teamAId === myId ? next.teamB : next.teamA) : '';
  const boardNo = next?.boardName?.replace('番台', '') ?? null;

  return (
    <div className="flex flex-col gap-7">
      <section>
        <p className="text-[13px] font-medium text-live-text">{snap.statusLabel}</p>
        <h1 className="mt-0.5 text-[24px] font-semibold text-fg">{snap.tournamentName}</h1>
        <p className="tnum mt-1 text-[13px] text-muted">{t.top.progress(snap.playedCount, snap.totalCount)}</p>
      </section>

      {/* 主役：あなたの次の試合 */}
      <section>
        <h2 className="mb-2 text-[13px] font-medium text-muted">{t.top.nextMatch}</h2>
        {next ? <NextMatch next={next} opponent={opponent} boardNo={boardNo} after={after} slug={snap.slug} /> : (
          <p className="text-[15px] text-muted">{t.top.noNext}</p>
        )}
      </section>

      {/* ボードの状況（行区切り・カードにしない） */}
      <section>
        <h2 className="mb-1 text-[13px] font-medium text-muted">{t.top.boards}</h2>
        <ul className="divide-y divide-line-subtle border-y border-line-subtle">
          {snap.boards.map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-3">
              <span className="tnum w-10 text-[17px] font-semibold text-fg">{b.name.replace('番台', '')}</span>
              {b.current ? (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="clip block text-[15px] text-fg">
                      {b.current.teamA} <span className="text-muted">vs</span> {b.current.teamB}
                    </span>
                    <span className="tnum text-[12px] text-muted">経過 {b.elapsedMin}分</span>
                  </span>
                  <StateLabel state={b.current.state} />
                </>
              ) : (
                <span className="flex-1 text-[13px] text-muted">空き</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function NextMatch({
  next,
  opponent,
  boardNo,
  after,
  slug,
}: {
  next: Match;
  opponent: string;
  boardNo: string | null;
  after: number;
  slug: string;
}) {
  return (
    <div className="border-y border-line-subtle py-4">
      <div className="flex items-end gap-3">
        {boardNo ? (
          <div className="flex items-baseline gap-1">
            <span className="tnum text-[72px] leading-none font-semibold text-accent-text">{boardNo}</span>
            <span className="pb-1 text-[15px] text-muted">{t.top.board}</span>
          </div>
        ) : (
          <div className="tnum pb-2 text-[20px] font-medium text-muted">台は調整中</div>
        )}
        <div className="flex-1 pb-1">
          <p className="tnum text-[12px] text-muted">
            第{next.seqNo}試合{next.groupName ? `・${next.groupName}組` : `・${next.roundLabel}`}
          </p>
          <p className="clip mt-0.5 text-[17px] font-medium text-fg">{opponent}</p>
          {next.state === 'pending' && <p className="tnum mt-0.5 text-[13px] text-muted">{t.top.after(after)}</p>}
        </div>
      </div>
      <div className="mt-4">
        {next.state === 'pending' && (
          <p className="rounded-[var(--radius-sm)] bg-surface px-3 py-2.5 text-center text-[13px] text-muted">
            {t.top.waiting}
          </p>
        )}
        {next.state === 'called' && (
          <Link href={{ pathname: '/t/report/', query: { s: slug, m: next.id } }} className="block">
            <Button variant="primary" size="lg" className="w-full">
              {t.top.start}
            </Button>
          </Link>
        )}
        {next.state === 'in_progress' && (
          <Link href={{ pathname: '/t/report/', query: { s: slug, m: next.id } }} className="block">
            <Button variant="primary" size="lg" className="w-full">
              {t.top.report}
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}
