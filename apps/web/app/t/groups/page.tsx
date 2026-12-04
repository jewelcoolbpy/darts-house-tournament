'use client';

import { useState } from 'react';

import { t } from '@/lib/messages';
import { getDemoSnapshot } from '@/lib/demo';

export default function GroupsPage() {
  const snap = getDemoSnapshot();
  const [active, setActive] = useState(snap.groups[0]?.name ?? 'A');
  const group = snap.groups.find((g) => g.name === active) ?? snap.groups[0];
  if (!group) return null;

  const seats = group.teamIds;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold">{t.groups.heading}</h1>

      <div className="flex gap-2" role="tablist" aria-label="グループ">
        {snap.groups.map((g) => (
          <button
            key={g.name}
            role="tab"
            aria-selected={g.name === active}
            onClick={() => setActive(g.name)}
            className="min-h-[var(--tap-min)] flex-1 rounded-lg px-3 font-bold"
            style={{
              backgroundColor: g.name === active ? 'var(--darts-red)' : 'var(--card)',
              color: g.name === active ? '#fff6f0' : 'var(--muted-foreground)',
            }}
          >
            {g.name}組
          </button>
        ))}
      </div>

      {/* ロビン表：対戦なしは × （設計書 10.3） */}
      <section className="-mx-4 overflow-x-auto px-4">
        <table className="tnum w-full border-separate border-spacing-0 text-center text-sm">
          <thead>
            <tr>
              <th className="bg-background sticky left-0 z-10 p-1" />
              {seats.map((_, i) => (
                <th key={i} className="text-muted-foreground p-1 font-semibold">
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {seats.map((rowId, r) => (
              <tr key={rowId}>
                <th className="bg-background sticky left-0 z-10 max-w-[84px] truncate p-1 text-right text-xs font-medium">
                  {r + 1}. {snap.teamName(rowId)}
                </th>
                {seats.map((colId, c) => {
                  if (r === c) return <td key={c} className="bg-muted/40 p-1 text-muted-foreground">＼</td>;
                  const m = group.cell(rowId, colId);
                  if (!m) return <td key={c} className="p-1 text-muted-foreground" title={t.groups.cross}>×</td>;
                  if (m.status === 'completed') {
                    const win = m.winnerTeamId === rowId;
                    const a = m.teamAId === rowId ? m.legsA : m.legsB;
                    const b = m.teamAId === rowId ? m.legsB : m.legsA;
                    return (
                      <td key={c} className="p-1 font-bold" style={{ color: win ? 'var(--st-completed)' : 'var(--muted-foreground)' }}>
                        {a}-{b}
                      </td>
                    );
                  }
                  const dot = m.status === 'in_progress' ? 'var(--st-progress)' : m.status === 'called' ? 'var(--st-called)' : 'var(--st-pending)';
                  return (
                    <td key={c} className="p-1">
                      <span className="inline-block size-2 rounded-full" style={{ backgroundColor: dot }} aria-label={m.status} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* 順位表（設計書 F-404） */}
      <section>
        <h2 className="text-muted-foreground mb-2 text-sm font-semibold">{t.groups.standings}</h2>
        <div className="border-border overflow-hidden rounded-xl border">
          <table className="tnum w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs">
              <tr>
                <th className="p-2 text-left">順位</th>
                <th className="p-2 text-left">チーム</th>
                <th className="p-2">勝</th>
                <th className="p-2">負</th>
                <th className="p-2">LEG</th>
              </tr>
            </thead>
            <tbody>
              {group.standings.map((row) => (
                <tr key={row.teamId} className="border-border border-t">
                  <td className="p-2 font-bold">
                    {row.rank}
                    {row.tied && <span className="text-muted-foreground text-xs">タイ</span>}
                  </td>
                  <td className="max-w-[120px] truncate p-2">{snap.teamName(row.teamId)}</td>
                  <td className="p-2 text-center font-semibold" style={{ color: 'var(--st-completed)' }}>{row.wins}</td>
                  <td className="p-2 text-center text-muted-foreground">{row.losses}</td>
                  <td className="p-2 text-center">
                    <span className="text-muted-foreground">{row.legsWon}-{row.legsLost}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">暫定順位（未消化の試合があります）</p>
      </section>
    </div>
  );
}
