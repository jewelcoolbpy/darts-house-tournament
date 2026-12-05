'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Grid3x3, Trophy, User } from 'lucide-react';

import { cx } from '@/lib/cx';
import { messages, t } from '@/lib/messages';
import { BASE_PATH } from '@/lib/site.config';

export function DemoBanner() {
  return (
    <div className="bg-accent-surface py-1 text-center text-[12px] font-medium text-accent-text" role="note">
      {t.demoBanner}
    </div>
  );
}

export function AppHeader({ updatedAt }: { updatedAt: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line-subtle bg-canvas/85 backdrop-blur">
      <div className="mx-auto flex max-w-[560px] items-center justify-between px-5 py-3">
        <span className="text-[15px] font-semibold text-fg">{messages.app.name}</span>
        <span className="flex items-center gap-2 text-[12px] text-muted">
          <span className="tnum">
            {t.updatedAt} {updatedAt}
          </span>
          <span className="size-1.5 rounded-full" style={{ backgroundColor: 'var(--live-solid)' }} aria-hidden title={t.conn.live} />
        </span>
      </div>
    </header>
  );
}

// 参加者ナビは3項目（ロビン・決勝・マイ）。配色・形は navigation-color-reference.png 準拠
const TABS = [
  { href: '/t/groups/', label: t.nav.groups, Icon: Grid3x3 },
  { href: '/t/bracket/', label: t.nav.bracket, Icon: Trophy },
  { href: '/t/me/', label: t.nav.me, Icon: User },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  const path = pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) : pathname;
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 px-4"
      style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom))' }}
      aria-label="画面切り替え"
    >
      <ul
        className="mx-auto flex max-w-[480px] items-stretch rounded-[var(--radius-nav)] bg-accent px-2 py-1.5"
        style={{ boxShadow: 'var(--shadow-primary)' }}
      >
        {TABS.map(({ href, label, Icon }) => {
          const active = path === href || path.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-accent-fg"
              >
                <span
                  className={cx('flex size-8 items-center justify-center rounded-full transition-colors', active && 'bg-accent-soft')}
                >
                  <Icon size={20} strokeWidth={active ? 2.25 : 1.9} aria-hidden />
                </span>
                <span className="text-[11px] font-medium leading-none whitespace-nowrap">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
