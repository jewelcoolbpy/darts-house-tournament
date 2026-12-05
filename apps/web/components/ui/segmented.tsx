'use client';

import { cx } from '@/lib/cx';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex gap-1 rounded-[var(--radius-segment)] border border-line bg-surface p-1"
      style={{ boxShadow: 'var(--shadow-sm)' }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'min-h-[40px] min-w-0 flex-1 rounded-[7px] px-2 text-[13px] whitespace-nowrap transition-colors duration-[120ms]',
              active ? 'bg-accent font-bold text-accent-fg' : 'font-medium text-muted hover:text-fg',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
