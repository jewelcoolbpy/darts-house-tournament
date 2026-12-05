'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Toast } from '@/components/ui/toast';
import {} from '@/lib/demo';
import { useSnapshot } from '@/lib/use-snapshot';
import { t } from '@/lib/messages';

type TeamType = 1 | 2 | 3;

export default function EntryPage() {
  const snap = useSnapshot();
  // デモ：チーム編成はダブルス前提（本番は大会設定から渡す）
  const teamType: TeamType = 2;

  const [players, setPlayers] = useState<string[]>(() => Array(teamType).fill(''));
  const [registered, setRegistered] = useState<string[]>(['鈴木 / 高橋', '田中 / 伊藤']);
  const [done, setDone] = useState(false);

  const canSubmit = players.every((p) => p.trim().length > 0);
  const submit = () => {
    setRegistered((r) => [players.map((p) => p.trim()).join(' / '), ...r]);
    setPlayers(Array(teamType).fill(''));
    setDone(true);
  };

  return (
    <div className="flex flex-col gap-6">
      <section>
        <p className="text-[13px] text-live-text">{snap.statusLabel}</p>
        <h1 className="mt-0.5 text-[22px] font-semibold text-fg">{snap.tournamentName}</h1>
      </section>

      <section className="flex flex-col gap-3 border-y border-line-subtle py-5">
        <p className="text-[15px] text-muted">{t.entry.lead}</p>
        {players.map((val, i) => (
          <label key={i} className="flex flex-col gap-1">
            <span className="text-[13px] text-muted">{t.entry.player(i + 1)}</span>
            <input
              value={val}
              onChange={(e) => setPlayers((p) => p.map((x, j) => (j === i ? e.target.value : x)))}
              inputMode="text"
              autoComplete="off"
              className="min-h-[52px] rounded-[var(--radius-sm)] border border-line bg-surface px-3 text-[17px] text-fg outline-none focus:border-accent"
              placeholder={t.entry.player(i + 1)}
            />
          </label>
        ))}
        <Button variant="primary" size="lg" className="mt-1 w-full" disabled={!canSubmit} onClick={submit}>
          {t.entry.submit}
        </Button>
      </section>

      <section>
        <h2 className="mb-1 text-[13px] font-medium text-muted">{t.entry.registered}</h2>
        <ul className="divide-y divide-line-subtle border-y border-line-subtle">
          {registered.map((name, i) => (
            <li key={i} className="tnum flex items-center gap-3 py-3 text-[15px] text-fg">
              <span className="w-6 text-muted">{registered.length - i}</span>
              <span className="clip flex-1">{name}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-muted">{t.entry.staffNote}</p>
      </section>

      {done && <Toast message={t.entry.done} onDone={() => setDone(false)} />}
    </div>
  );
}
