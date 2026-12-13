import { createClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth';
import StockScanner from '@/components/scan/StockScanner';
import type { Product } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ScanPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const { data: products } = await supabase
    .from('products')
    .select('id, name, sku, barcode, stock_quantity, category, price, reorder_level, image_url, description, created_by, created_at, updated_at')
    .order('name', { ascending: true });

  return (
    <StockScanner
      isAdmin={profile.role === 'admin'}
      products={(products || []) as Product[]}
    />
  );
}
