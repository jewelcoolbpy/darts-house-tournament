import { t } from '@/lib/messages';
import type { DemoMatchStatus } from '@/lib/demo';

const STYLE: Record<DemoMatchStatus, { label: string; color: string }> = {
  pending: { label: t.status.pending, color: 'var(--st-pending)' },
  called: { label: t.status.called, color: 'var(--st-called)' },
  in_progress: { label: t.status.in_progress, color: 'var(--st-progress)' },
  completed: { label: t.status.completed, color: 'var(--st-completed)' },
  walkover: { label: t.status.walkover, color: 'var(--st-walkover)' },
};

export function StatusBadge({ status }: { status: DemoMatchStatus }) {
  const s = STYLE[status];
  return (
    <span
      className="tnum inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold"
      style={{ color: s.color, backgroundColor: `color-mix(in oklch, ${s.color} 18%, transparent)` }}
    >
      {status === 'in_progress' && (
        <span className="animate-darts-pulse size-2 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
      )}
      {s.label}
    </span>
  );
}
