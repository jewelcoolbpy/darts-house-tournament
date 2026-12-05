import { Check } from 'lucide-react';

import { cx } from '@/lib/cx';

/** タスク進捗バー：◯ー⚫︎ー◯ のように現在地を視覚化する */
export function WizardSteps({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="flex items-start" aria-label="進捗">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex flex-1 flex-col items-center">
            <div className="flex w-full items-center">
              <span className={cx('h-0.5 flex-1', i === 0 ? 'opacity-0' : done || active ? 'bg-accent' : 'bg-line')} aria-hidden />
              <span
                className={cx(
                  'flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-[12px] font-semibold',
                  done
                    ? 'border-accent bg-accent text-accent-fg'
                    : active
                      ? 'border-accent text-accent-text'
                      : 'border-line text-muted',
                )}
                aria-current={active ? 'step' : undefined}
              >
                {done ? <Check size={14} strokeWidth={2.5} aria-hidden /> : i + 1}
              </span>
              <span className={cx('h-0.5 flex-1', i === steps.length - 1 ? 'opacity-0' : done ? 'bg-accent' : 'bg-line')} aria-hidden />
            </div>
            <span className={cx('mt-1.5 text-center text-[11px]', active ? 'font-semibold text-fg' : 'text-muted')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
