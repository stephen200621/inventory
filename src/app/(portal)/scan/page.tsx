import { requireAuth } from '@/lib/auth';
import StockScanner from '@/components/scan/StockScanner';

export const dynamic = 'force-dynamic';

export default async function ScanPage() {
  const profile = await requireAuth();
  return <StockScanner isAdmin={profile.role === 'admin'} />;
}
