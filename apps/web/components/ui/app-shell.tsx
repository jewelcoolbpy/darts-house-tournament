'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Grid3x3, ListOrdered, Trophy, User } from 'lucide-react';

import { cx } from '@/lib/cx';
import { messages, t } from '@/lib/messages';
import { BASE_PATH } from '@/lib/site.config';

export function DemoBanner() {
  return (
    <div className="bg-accent-weak py-1 text-center text-[12px] font-medium text-accent-text" role="note">
      {t.demoBanner}
    </div>
  );
}

export function AppHeader({ updatedAt }: { updatedAt: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line-subtle bg-canvas/90 backdrop-blur">
      <div className="mx-auto flex max-w-[560px] items-center justify-between px-4 py-2.5">
        <span className="text-[15px] font-medium text-fg">{messages.app.name}</span>
        <span className="flex items-center gap-2 text-[12px] text-muted">
          <span className="tnum">
            {t.updatedAt} {updatedAt}
          </span>
          <span className="flex items-center gap-1" title={t.conn.live}>
            <span className="size-1.5 rounded-full" style={{ backgroundColor: 'var(--live-solid)' }} aria-hidden />
          </span>
        </span>
      </div>
    </header>
  );
}

const TABS = [
  { href: '/t/live/', label: t.nav.live, Icon: Activity },
  { href: '/t/groups/', label: t.nav.groups, Icon: Grid3x3 },
  { href: '/t/matches/', label: t.nav.matches, Icon: ListOrdered },
  { href: '/t/bracket/', label: t.nav.bracket, Icon: Trophy },
  { href: '/t/me/', label: t.nav.me, Icon: User },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  const path = pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) : pathname;
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line-subtle bg-canvas/95 backdrop-blur"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="画面切り替え"
    >
      <ul className="mx-auto grid max-w-[560px] grid-cols-5">
        {TABS.map(({ href, label, Icon }) => {
          const active = path === href || (href !== '/t/live/' && path.startsWith(href));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'flex min-h-[52px] flex-col items-center justify-center gap-1 text-[11px] font-medium',
                  active ? 'text-accent-text' : 'text-muted',
                )}
              >
                <Icon size={20} strokeWidth={active ? 2 : 1.75} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
