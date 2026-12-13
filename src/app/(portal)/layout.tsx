import { requireAuth } from '@/lib/auth';
import { getTopBarMetrics } from '@/lib/metrics';
import AppShell from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [profile, metrics] = await Promise.all([requireAuth(), getTopBarMetrics()]);
  return (
    <AppShell profile={profile} metrics={metrics}>
      {children}
    </AppShell>
  );
}
