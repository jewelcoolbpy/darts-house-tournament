'use client';

import { useEffect } from 'react';

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 2400);
    return () => clearTimeout(id);
  }, [onDone]);
  return (
    <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-50 flex justify-center px-4" role="status">
      <div
        className="rounded-[var(--radius-sm)] border border-line bg-surface px-4 py-2.5 text-[15px] font-medium text-fg"
        style={{ boxShadow: 'var(--shadow-overlay)' }}
      >
        {message}
      </div>
    </div>
  );
}
