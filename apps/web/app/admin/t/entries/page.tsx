'use client';

import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select } from '@/components/ui/select';
import { cx } from '@/lib/cx';
import { t } from '@/lib/messages';

interface Entry {
  id: string;
  name: string;
  rt: number | null;
  affiliation: string;
  entered: boolean;
  paid: boolean;
  cancelled?: boolean;
}

// デモ用のエントリー（実データ接続は P1）
const INITIAL: Entry[] = [
  { id: 'e1', name: '山田 / 佐藤', rt: 12, affiliation: 'A店', entered: true, paid: true },
  { id: 'e2', name: '鈴木 / 高橋', rt: 10, affiliation: 'A店', entered: true, paid: true },
  { id: 'e3', name: '田中 / 伊藤', rt: 9, affiliation: 'B店', entered: true, paid: false },
  { id: 'e4', name: '渡辺 / 中村', rt: 8, affiliation: 'B店', entered: true, paid: false },
  { id: 'e5', name: '小林 / 加藤', rt: 7, affiliation: '—', entered: true, paid: true },
  { id: 'e6', name: '吉田 / 山本', rt: 6, affiliation: 'C店', entered: false, paid: false },
  { id: 'e7', name: '松本 / 井上', rt: 5, affiliation: '—', entered: true, paid: false },
  { id: 'e8', name: '木村 / 林', rt: null, affiliation: 'A店', entered: false, paid: false },
  { id: 'e9', name: '清水 / 斎藤', rt: 11, affiliation: 'C店', entered: true, paid: true },
  { id: 'e10', name: '山口 / 森', rt: 4, affiliation: '—', entered: true, paid: true, cancelled: true },
];

type Filter = 'all' | 'unconfirmed' | 'unpaid';

export default function EntriesPage() {
  const [rows, setRows] = useState<Entry[]>(INITIAL);
  const [filter, setFilter] = useState<Filter>('all');

  const active = rows.filter((r) => !r.cancelled);
  const summary = {
    total: active.length,
    entered: active.filter((r) => r.entered).length,
    unconfirmed: active.filter((r) => !r.entered).length,
    paid: active.filter((r) => r.entered && r.paid).length,
    unpaid: active.filter((r) => r.entered && !r.paid).length,
  };

  const shown = useMemo(
    () =>
      rows.filter((r) => {
        if (r.cancelled) return filter === 'all';
        if (filter === 'unconfirmed') return !r.entered;
        if (filter === 'unpaid') return r.entered && !r.paid;
        return true;
      }),
    [rows, filter],
  );

  const set = (id: string, patch: Partial<Entry>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[20px] font-semibold text-fg">{t.admin.entries.title}</h1>
        <Button variant="primary" size="md">
          <Plus size={18} strokeWidth={2} aria-hidden />
          {t.admin.entries.add}
        </Button>
      </div>
      <p className="text-[13px] text-muted">{t.admin.entries.lead}</p>

      {/* 集計 */}
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label={t.admin.entries.total} value={summary.total} />
        <Stat label={t.admin.entries.entered} value={summary.entered} tone="accent" />
        <Stat label={t.admin.entries.unconfirmed} value={summary.unconfirmed} />
        <Stat label={t.admin.entries.paid} value={summary.paid} tone="success" />
        <Stat label={t.admin.entries.unpaid} value={summary.unpaid} tone="warning" />
      </section>

      <div className="max-w-[220px]">
        <Select
          label={t.admin.entries.filter}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t.admin.entries.all },
            { value: 'unconfirmed', label: t.admin.entries.unconfirmed },
            { value: 'unpaid', label: t.admin.entries.unpaid },
          ]}
        />
      </div>

      {/* 一覧（白カード・直接チェック） */}
      <section className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-card)]">
        <div className="grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-2 border-b border-line-subtle px-4 py-2.5 text-[12px] font-medium text-muted">
          <span>{t.admin.entries.head.name}</span>
          <span className="w-10 text-right">{t.admin.entries.head.rt}</span>
          <span className="hidden w-16 text-center sm:block">{t.admin.entries.head.affiliation}</span>
          <span className="w-16 text-center">{t.admin.entries.head.entry}</span>
          <span className="w-16 text-center">{t.admin.entries.head.pay}</span>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-[14px] text-muted">{t.admin.entries.none}</p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {shown.map((r) => (
              <li
                key={r.id}
                className={cx('grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-2 px-4 py-1.5', r.cancelled && 'opacity-50')}
              >
                <span className="min-w-0">
                  <span className="clip block text-[15px] text-fg">{r.name}</span>
                  {r.cancelled && <span className="text-[11px] text-danger-text">{t.admin.entries.cancelled}</span>}
                </span>
                <span className="tnum w-10 text-right text-[14px] text-muted">{r.rt ?? '—'}</span>
                <span className="hidden w-16 truncate text-center text-[13px] text-muted sm:block">{r.affiliation}</span>
                <span className="flex w-16 justify-center">
                  <Checkbox checked={r.entered} onChange={(v) => set(r.id, { entered: v })} label={`${r.name} のエントリー`} />
                </span>
                <span className="flex w-16 justify-center">
                  <Checkbox checked={r.paid} onChange={(v) => set(r.id, { paid: v })} label={`${r.name} の支払い`} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'accent' | 'success' | 'warning' }) {
  const color = tone === 'accent' ? 'text-accent-text' : tone === 'success' ? 'text-live-text' : tone === 'warning' ? 'text-warning-text' : 'text-fg';
  return (
    <div className="rounded-[var(--radius-card-sm)] bg-surface px-3 py-2.5 shadow-[var(--shadow-sm)]">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={cx('tnum mt-0.5 text-[22px] font-semibold', color)}>{value}</p>
    </div>
  );
}
