'use client';

import Link from 'next/link';

import { t } from '@/lib/messages';
import { getDemoSnapshot } from '@/lib/demo';

const TABS = [
  { href: '/t/live/', label: '進行状況', desc: 'ボード別の試合中・次の試合' },
  { href: '/t/groups/', label: 'ロビン表・順位', desc: 'グループごとの対戦と順位' },
  { href: '/t/matches/', label: '試合一覧', desc: '通し番号順・自分の試合' },
  { href: '/t/bracket/', label: '決勝トーナメント', desc: '勝ち上がり表' },
  { href: '/t/me/', label: 'マイチーム', desc: '次の試合・結果入力' },
] as const;

export default function TournamentTop() {
  const snap = getDemoSnapshot();
  const inProgress = snap.matches.filter((m) => m.status === 'in_progress').length;
  const done = snap.matches.filter((m) => m.status === 'completed').length;

  return (
    <div className="flex flex-col gap-5">
      <section>
        <p className="text-muted-foreground text-xs font-semibold" style={{ color: 'var(--st-progress)' }}>
          {snap.statusLabel}
        </p>
        <h1 className="mt-1 text-2xl font-bold">{snap.tournamentName}</h1>
        <div className="tnum text-muted-foreground mt-2 flex gap-4 text-sm">
          <span>{snap.teams.length} チーム</span>
          <span>試合中 {inProgress}</span>
          <span>消化 {done}</span>
        </div>
      </section>

      {snap.notice && (
        <section
          className="rounded-xl p-3 text-sm"
          style={{ backgroundColor: 'color-mix(in oklch, var(--st-called) 16%, transparent)' }}
        >
          {snap.notice}
        </section>
      )}

      <nav className="flex flex-col gap-2" aria-label="各画面への入口">
        {TABS.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className="border-border bg-card flex min-h-[var(--tap-min)] items-center justify-between rounded-xl border px-4 py-3"
          >
            <span>
              <span className="font-semibold">{tab.label}</span>
              <span className="text-muted-foreground block text-xs">{tab.desc}</span>
            </span>
            <span className="text-muted-foreground" aria-hidden>
              ›
            </span>
          </Link>
        ))}
      </nav>

      <p className="text-muted-foreground text-center text-xs">{t.conn.live}</p>
    </div>
  );
}
