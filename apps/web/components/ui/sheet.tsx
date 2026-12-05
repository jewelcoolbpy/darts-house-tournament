'use client';

import { useEffect } from 'react';

import { cx } from '@/lib/cx';

export function Sheet({
  open,
  onClose,
  dismissable = true,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  dismissable?: boolean;
  labelledBy?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, dismissable, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center"
      style={{ backgroundColor: 'rgba(16, 42, 46, 0.38)' }}
      onClick={() => dismissable && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        className={cx(
          'w-full max-w-[560px] rounded-t-[var(--radius-sheet)] bg-surface',
          'px-5 pt-4 pb-[calc(20px+env(safe-area-inset-bottom))]',
        )}
        style={{ boxShadow: 'var(--shadow-overlay)', animation: 'sheet-in var(--dur-sheet) var(--ease-enter)' }}
      >
        {children}
      </div>
      <style>{`@keyframes sheet-in{from{transform:translateY(12px);opacity:.6}to{transform:none;opacity:1}}
      @media (prefers-reduced-motion: reduce){[role=dialog]{animation:none!important}}`}</style>
    </div>
  );
}
