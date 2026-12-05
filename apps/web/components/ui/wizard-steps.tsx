import { Check } from 'lucide-react';

import { cx } from '@/lib/cx';

/**
 * 大会作成ウィザードの進捗（PART B 9 Step Indicator / A6 ●━◉━○）。
 * 現在=36px・数字18px白太字／完了=24px白チェック／未完了=24px淡背景。
 * 円の拡大で線・タイトルがずれないよう 36px 固定高の行で中心を揃える。
 */
export function WizardSteps({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="flex items-start" aria-label="進捗">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex flex-1 flex-col items-center">
            <div className="flex h-9 w-full items-center">
              <span className={cx('h-0.5 flex-1', i === 0 ? 'opacity-0' : done || active ? 'bg-accent' : 'bg-line')} aria-hidden />
              {active ? (
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-[18px] font-bold text-accent-fg"
                  style={{ boxShadow: 'var(--shadow-primary)' }}
                  aria-current="step"
                >
                  {i + 1}
                </span>
              ) : done ? (
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
                  <Check size={14} strokeWidth={2.5} aria-hidden />
                </span>
              ) : (
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-surface text-[13px] font-semibold text-muted">
                  {i + 1}
                </span>
              )}
              <span className={cx('h-0.5 flex-1', i === steps.length - 1 ? 'opacity-0' : done ? 'bg-accent' : 'bg-line')} aria-hidden />
            </div>
            <span className={cx('mt-1.5 text-center text-[11px] whitespace-nowrap', active ? 'font-bold text-fg' : 'text-muted')}>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
