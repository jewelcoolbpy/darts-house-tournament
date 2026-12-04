'use client';

import { Minus, Plus } from 'lucide-react';

export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
  suffix,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  label: string;
  suffix?: string;
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[15px] text-fg">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${label}を減らす`}
          onClick={() => set(value - 1)}
          disabled={value <= min}
          className="flex size-11 items-center justify-center rounded-[var(--radius-sm)] border border-line text-fg hover:bg-control disabled:opacity-40"
        >
          <Minus size={20} strokeWidth={1.75} aria-hidden />
        </button>
        <span className="tnum w-14 text-center text-[20px] font-semibold text-fg">
          {value}
          {suffix && <span className="ml-0.5 text-[13px] font-normal text-muted">{suffix}</span>}
        </span>
        <button
          type="button"
          aria-label={`${label}を増やす`}
          onClick={() => set(value + 1)}
          disabled={value >= max}
          className="flex size-11 items-center justify-center rounded-[var(--radius-sm)] border border-line text-fg hover:bg-control disabled:opacity-40"
        >
          <Plus size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </div>
  );
}
