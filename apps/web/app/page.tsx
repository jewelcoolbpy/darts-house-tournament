import Link from 'next/link';

import { messages, t } from '@/lib/messages';
import { IS_DEMO } from '@/lib/site.config';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center gap-5 px-6 py-10 text-center">
      <div>
        <p className="text-sm font-semibold" style={{ color: 'var(--darts-red)' }}>
          {messages.app.name}
        </p>
        <h1 className="mt-2 text-3xl font-bold">ダーツ ハウストーナメント</h1>
        <p className="text-muted-foreground mt-3 text-sm">{messages.app.description}</p>
      </div>
      {IS_DEMO && (
        <p className="text-muted-foreground rounded-lg px-3 py-2 text-xs" style={{ backgroundColor: 'color-mix(in oklch, var(--darts-red) 14%, transparent)' }}>
          {t.demoBanner}
        </p>
      )}
      <Link
        href={{ pathname: '/t/', query: { s: 'demo' } }}
        className="mx-auto flex min-h-[56px] w-full items-center justify-center rounded-xl text-base font-bold"
        style={{ backgroundColor: 'var(--darts-red)', color: '#fff6f0' }}
      >
        大会を見る
      </Link>
    </main>
  );
}
