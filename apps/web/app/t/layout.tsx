import { AppHeader, DemoBanner } from '@/components/darts/app-header';
import { BottomNav } from '@/components/darts/bottom-nav';
import { getDemoSnapshot } from '@/lib/demo';

export default function ParticipantLayout({ children }: { children: React.ReactNode }) {
  const snap = getDemoSnapshot();
  return (
    <div className="min-h-dvh">
      <DemoBanner />
      <AppHeader updatedAt={snap.updatedAt} />
      <main className="mx-auto max-w-[480px] px-4 pt-4 pb-24">{children}</main>
      <BottomNav />
    </div>
  );
}
