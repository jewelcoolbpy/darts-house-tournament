import { t } from '@/lib/messages';
import type { MatchState } from '@/lib/demo';

const COLOR: Record<MatchState, string> = {
  pending: 'var(--text-muted)',
  called: 'var(--accent-text)',
  in_progress: 'var(--live-text)',
  completed: 'var(--text-muted)',
  walkover: 'var(--text-muted)',
};

/** 状態ラベル（色＋文字。試合中だけ明滅ドット） */
export function StateLabel({ state }: { state: MatchState }) {
  return (
    <span className="tnum inline-flex items-center gap-1.5 text-[13px] font-medium" style={{ color: COLOR[state] }}>
      {state === 'in_progress' && (
        <span className="animate-live size-1.5 rounded-full" style={{ backgroundColor: 'var(--live-solid)' }} aria-hidden />
      )}
      {t.state[state]}
    </span>
  );
}
