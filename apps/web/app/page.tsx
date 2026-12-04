import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { messages, t } from '@/lib/messages';
import { IS_DEMO } from '@/lib/site.config';

import './globals.css';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center gap-6 px-6 py-10">
      <div>
        <p className="text-[13px] font-medium text-accent-text">{messages.app.name}</p>
        <h1 className="mt-2 text-[32px] font-semibold text-fg">ダーツ ハウストーナメント</h1>
        <p className="mt-3 text-[15px] text-muted">{messages.app.description}</p>
      </div>
      {IS_DEMO && (
        <p className="w-fit rounded-[var(--radius-sm)] bg-accent-weak px-3 py-1.5 text-[12px] font-medium text-accent-text">
          {t.demoBanner}
        </p>
      )}
      <Link href={{ pathname: '/t/', query: { s: 'demo' } }} className="block">
        <Button variant="primary" size="lg" className="w-full">
          {t.home.cta}
        </Button>
      </Link>
    </main>
  );
}
