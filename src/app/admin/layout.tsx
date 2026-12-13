import { requireAdmin } from '@/lib/auth';
import { getTopBarMetrics } from '@/lib/metrics';
import AppShell from '@/components/AppShell';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [profile, metrics] = await Promise.all([requireAdmin(), getTopBarMetrics()]);
  return (
    <AppShell profile={profile} metrics={metrics}>
      {children}
    </AppShell>
  );
}
