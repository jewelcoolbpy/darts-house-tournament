'use client';

import { ChevronDown } from 'lucide-react';

import { cx } from '@/lib/cx';

/** 白いプルダウン（PART B 9 Select）。入力欄と同じ視覚体系・右にシェブロン・選択値は1行。 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: string }[];
  label: string;
  className?: string;
}) {
  return (
    <div className={cx('relative', className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={cx(
          'h-11 w-full min-w-0 appearance-none truncate rounded-[var(--radius-input)] border border-line bg-surface',
          'pl-3 pr-9 text-[15px] font-medium text-fg outline-none',
          'focus:border-accent focus:ring-2 focus:ring-[color-mix(in_srgb,var(--accent-solid)_30%,transparent)]',
        )}
        style={{ boxShadow: 'var(--shadow-sm)' }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={18} strokeWidth={2} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" aria-hidden />
    </div>
  );
}
