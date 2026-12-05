'use client';

import { Check } from 'lucide-react';

import { cx } from '@/lib/cx';

/** エントリー・支払い確認等のチェックボックス（PART B 9 Checkbox）。選択=ターコイズ、タップ領域44px。 */
export function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex size-11 items-center justify-center"
    >
      <span
        className={cx(
          'flex size-6 items-center justify-center rounded-[6px] border-2 transition-colors',
          checked ? 'border-accent bg-accent' : 'border-line bg-surface',
        )}
      >
        {checked && <Check size={16} strokeWidth={3} className="text-accent-fg" aria-hidden />}
      </span>
    </button>
  );
}
