import Link from 'next/link';

import { DemoBanner } from '@/components/ui/app-shell';
import { messages } from '@/lib/messages';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <DemoBanner />
      <header className="border-b border-line-subtle">
        <div className="mx-auto flex max-w-[1280px] items-center gap-6 px-6 py-3">
          <span className="text-[15px] font-semibold text-fg">{messages.app.name}</span>
          <nav className="flex gap-4 text-[13px] text-muted">
            <Link href={{ pathname: '/admin/t/timetable/', query: { id: 'demo' } }} className="hover:text-fg">
              台数と進行表
            </Link>
            <Link href={{ pathname: '/admin/t/setup/', query: { id: 'demo' } }} className="hover:text-fg">
              大会をつくる
            </Link>
            <Link href={{ pathname: '/admin/t/entries/', query: { id: 'demo' } }} className="hover:text-fg">
              エントリー
            </Link>
            <Link href={{ pathname: '/admin/t/groups/', query: { id: 'demo' } }} className="hover:text-fg">
              組とロビン
            </Link>
            <Link href={{ pathname: '/admin/t/run/', query: { id: 'demo' } }} className="hover:text-fg">
              進行ダッシュボード
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-6 py-6">{children}</main>
    </div>
  );
}
