import { messages, t } from '@/lib/messages';

export function DemoBanner() {
  return (
    <div
      className="w-full py-1.5 text-center text-xs font-bold tracking-wide"
      style={{ backgroundColor: 'var(--darts-red)', color: '#fff6f0' }}
      role="note"
    >
      {t.demoBanner}
    </div>
  );
}

export function AppHeader({ updatedAt }: { updatedAt: string }) {
  return (
    <header className="border-border bg-background/90 sticky top-0 z-10 border-b backdrop-blur">
      <div className="mx-auto flex max-w-[480px] items-center justify-between px-4 py-2">
        <span className="text-sm font-semibold">{messages.app.name}</span>
        <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <span className="tnum">
            {t.updatedAt} {updatedAt}
          </span>
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: 'var(--st-completed)' }}
            title={t.conn.live}
            aria-label={t.conn.live}
          />
        </span>
      </div>
    </header>
  );
}
