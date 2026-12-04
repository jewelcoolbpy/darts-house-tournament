'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { t } from '@/lib/messages';
import { BASE_PATH } from '@/lib/site.config';

const TABS = [
  { href: '/t/live/', label: t.nav.live, key: 'live' },
  { href: '/t/groups/', label: t.nav.groups, key: 'groups' },
  { href: '/t/matches/', label: t.nav.matches, key: 'matches' },
  { href: '/t/bracket/', label: t.nav.bracket, key: 'bracket' },
  { href: '/t/me/', label: t.nav.me, key: 'me' },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  // basePath を除いた比較
  const path = pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) : pathname;
  return (
    <nav
      className="border-border bg-card/95 fixed inset-x-0 bottom-0 z-20 border-t backdrop-blur"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="画面切り替え"
    >
      <ul className="mx-auto grid max-w-[480px] grid-cols-5">
        {TABS.map((tab) => {
          const active = path.startsWith(tab.href);
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                className="flex min-h-[var(--tap-min)] flex-col items-center justify-center gap-1 py-2 text-xs font-medium"
                style={{ color: active ? 'var(--darts-red)' : 'var(--muted-foreground)' }}
                aria-current={active ? 'page' : undefined}
              >
                <span
                  className="h-0.5 w-6 rounded-full"
                  style={{ backgroundColor: active ? 'var(--darts-red)' : 'transparent' }}
                  aria-hidden
                />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
