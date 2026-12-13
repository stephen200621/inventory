import { createClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth';
import BarcodeGenerator from '@/components/barcodes/BarcodeGenerator';
import type { InventoryUnit, Product } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function BarcodesPage({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string }>;
}) {
  await requireAuth();
  const { productId } = await searchParams;
  const supabase = await createClient();

  const [productsRes, generatedRes] = await Promise.all([
    supabase.from('products').select('*').order('name', { ascending: true }),
    supabase
      .from('inventory_units')
      .select('*')
      .eq('status', 'generated')
      .order('created_at', { ascending: false })
      .limit(300),
  ]);

  return (
    <BarcodeGenerator
      products={(productsRes.data || []) as Product[]}
      initialGeneratedUnits={(generatedRes.data || []) as InventoryUnit[]}
      initialProductId={productId || ''}
    />
  );
}
