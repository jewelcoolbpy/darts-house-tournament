import { AppHeader, BottomNav, DemoBanner } from '@/components/ui/app-shell';
import { getSnapshot } from '@/lib/demo';

export default function ParticipantLayout({ children }: { children: React.ReactNode }) {
  const snap = getSnapshot();
  return (
    <div className="min-h-dvh bg-canvas">
      <DemoBanner />
      <AppHeader updatedAt={snap.updatedAt} />
      <main className="mx-auto max-w-[560px] px-4 pt-5 pb-28">{children}</main>
      <BottomNav />
    </div>
  );
}
