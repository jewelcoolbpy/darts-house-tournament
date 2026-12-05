'use client';

import { useState } from 'react';

import { Select } from '@/components/ui/select';
import { cx } from '@/lib/cx';
import { t } from '@/lib/messages';
import { type Match } from '@/lib/demo';
import { useSnapshot } from '@/lib/use-snapshot';

export default function GroupsPage() {
  const snap = useSnapshot();
  // 初期値は自分の所属ロビン。未確定なら最初のロビン（A14）
  const [active, setActive] = useState(
    snap.groups.find((g) => g.teamIds.includes(snap.myTeamId))?.name ?? snap.groups[0]?.name ?? 'A',
  );
  const group = snap.groups.find((g) => g.name === active) ?? snap.groups[0];
  if (!group) return null;
  const seats = group.teamIds;
  const myId = snap.myTeamId;
  const advanceCount = group.advance ?? 2;
  const standBy = new Map(group.standings.map((row) => [row.teamId, row]));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[20px] font-semibold text-fg">{t.groups.title}</h1>

      <Select
        label="ロビンを選択"
        value={active}
        onChange={setActive}
        options={snap.groups.map((g) => ({ value: g.name, label: `${g.name}組` }))}
        className="max-w-[200px]"
      />

      {/* 星取表：白いカードに収め、順位表と同じコンテンツ幅。テーブルはカード内でスクロール */}
      <section className="rounded-[var(--radius-card)] bg-surface p-2 shadow-[var(--shadow-card)]">
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="星取表（横スクロール）">
          <table className="border-collapse border border-line text-center">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 border border-line bg-surface p-0" />
              {seats.map((_, i) => (
                <th key={i} className="tnum border border-line p-1 text-[11px] font-medium text-muted">
                  {i + 1}
                </th>
              ))}
              <th className="border border-line border-l-2 px-2 py-1 text-[11px] font-medium text-muted">勝</th>
              <th className="border border-line px-2 py-1 text-[11px] font-medium text-muted">負</th>
              <th className="border border-line px-1.5 py-1 text-[11px] font-medium text-muted">
                <span className="block leading-none">勝</span>
                <span className="block text-[9px] leading-tight text-muted">LEG</span>
              </th>
              <th className="border border-line px-1.5 py-1 text-[11px] font-medium text-muted">
                <span className="block leading-none">負</span>
                <span className="block text-[9px] leading-tight text-muted">LEG</span>
              </th>
              <th className="border border-line px-2 py-1 text-[11px] font-medium text-muted">順位</th>
            </tr>
          </thead>
          <tbody>
            {seats.map((rowId, r) => {
              const mineRow = rowId === myId;
              const st = standBy.get(rowId);
              const num = (strong = false) =>
                cx('tnum border border-line px-2 text-[14px]', strong ? 'font-semibold text-fg' : 'text-muted', mineRow && 'bg-[var(--accent-bg)]');
              return (
                <tr key={rowId}>
                  <th
                    scope="row"
                    className={cx(
                      'sticky left-0 z-10 w-[60px] min-w-[60px] border border-line bg-surface px-1 py-1 text-center align-middle',
                      mineRow && 'bg-[var(--accent-bg)]',
                    )}
                  >
                    <span className="tnum block text-[10px] leading-none text-muted">{r + 1}</span>
                    <span className="mt-0.5 flex flex-col items-center leading-tight">
                      {snap.teamName(rowId).split(' / ').map((part, i) => (
                        <span key={i} className="clip max-w-[56px] text-[12px] text-fg">
                          {part}
                        </span>
                      ))}
                    </span>
                  </th>
                  {seats.map((colId, c) => (
                    <Cell
                      key={c}
                      self={r === c}
                      match={r === c ? null : group.cell(rowId, colId)}
                      rowId={rowId}
                      highlight={mineRow}
                    />
                  ))}
                  <td className={cx(num(true), 'border-l-2')}>{st?.wins ?? 0}</td>
                  <td className={num()}>{st?.losses ?? 0}</td>
                  <td className={num()}>{st?.legsWon ?? 0}</td>
                  <td className={num()}>{st?.legsLost ?? 0}</td>
                  <td className={num(true)}>{st?.rank ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
          </table>
        </div>
      </section>

      {/* 順位表（白いカード） */}
      <section className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-card)]">
        <h2 className="mb-2 text-[13px] font-medium text-muted">{t.groups.standings}</h2>
        <table className="w-full border-y border-line-subtle text-[15px]">
          <thead>
            <tr className="text-[11px] text-muted">
              <th className="py-1.5 pr-2 text-left font-medium">順位</th>
              <th className="py-1.5 text-left font-medium">チーム</th>
              <th className="tnum py-1.5 text-right font-medium">勝</th>
              <th className="tnum py-1.5 text-right font-medium">負</th>
              <th className="tnum py-1.5 text-right font-medium">勝L</th>
              <th className="tnum py-1.5 text-right font-medium">負L</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {group.standings.map((row, i) => (
              <tr key={row.teamId} className={row.teamId === myId ? 'bg-[var(--accent-bg)]' : undefined}>
                <td className="tnum py-2 pr-2 font-semibold text-fg">
                  {row.rank}
                  {i < advanceCount && <span className="ml-1 text-[11px] font-medium text-accent-text">{t.groups.advance}</span>}
                  {row.tied && <span className="ml-1 text-[11px] text-muted">タイ</span>}
                </td>
                <td className="clip max-w-[128px] py-2 text-fg">{snap.teamName(row.teamId)}</td>
                <td className="tnum py-2 text-right font-semibold text-fg">{row.wins}</td>
                <td className="tnum py-2 text-right text-muted">{row.losses}</td>
                <td className="tnum py-2 text-right text-muted">{row.legsWon}</td>
                <td className="tnum py-2 text-right text-muted">{row.legsLost}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[12px] text-muted">{t.groups.provisional}（未消化の試合があります）</p>
      </section>
    </div>
  );
}

function Cell({ self, match, rowId, highlight }: { self: boolean; match: Match | null; rowId: string; highlight: boolean }) {
  const base = 'border border-line p-0 align-middle';
  const size = 'h-11 w-10 min-w-10';
  const hl = highlight ? 'bg-[var(--accent-bg)]' : '';
  if (self) {
    // 自分自身も「試合が当たらない」セル → 斜線（添付2のグループ表と同じ）
    return (
      <td className={cx(base, size, hl)} aria-label="自分">
        <span
          className="block h-full w-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(135deg, var(--border) 0, var(--border) 1px, transparent 1px, transparent 6px)',
          }}
          aria-hidden
        />
      </td>
    );
  }
  if (!match) {
    // 対戦なし＝試合が当たらない → 斜線（記号なし）。×は使わない
    return (
      <td className={cx(base, size, hl)} aria-label={t.groups.excluded}>
        <span
          className="block h-full w-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(135deg, var(--border) 0, var(--border) 1px, transparent 1px, transparent 6px)',
          }}
          aria-hidden
        />
      </td>
    );
  }
  if (match.state === 'completed') {
    const win = match.winnerTeamId === rowId;
    const a = match.teamAId === rowId ? match.legsA : match.legsB;
    const b = match.teamAId === rowId ? match.legsB : match.legsA;
    return (
      <td className={cx(base, size, hl)}>
        <span className={cx('block text-[15px] leading-tight', win ? 'font-semibold text-fg' : 'text-muted')}>
          {win ? '○' : '×'}
        </span>
        <span className="tnum block text-[12px] leading-tight text-muted">
          {a} - {b}
        </span>
      </td>
    );
  }
  if (match.state === 'in_progress' || match.state === 'called') {
    return (
      <td className={cx(base, size, hl)}>
        <span
          className={cx('mx-auto block size-1.5 rounded-full', match.state === 'in_progress' && 'animate-live')}
          style={{ backgroundColor: match.state === 'in_progress' ? 'var(--live-solid)' : 'var(--accent-solid)' }}
          aria-label={t.state[match.state]}
        />
      </td>
    );
  }
  // 未消化：試合番号
  return (
    <td className={cx(base, size, hl)}>
      <span className="tnum block text-[11px] text-muted">#{match.seqNo}</span>
    </td>
  );
}
