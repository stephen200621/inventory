import { createClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth';
import BarcodeGenerator from '@/components/barcodes/BarcodeGenerator';
import type { Product, ProductUnit } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function BarcodesPage({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string }>;
}) {
  await requireAuth();
  const { productId } = await searchParams;
  const supabase = await createClient();

  const [productsRes, unitsRes] = await Promise.all([
    supabase.from('products').select('*').order('name', { ascending: true }),
    supabase
      .from('product_units')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500),
  ]);

  return (
    <BarcodeGenerator
      products={(productsRes.data || []) as Product[]}
      initialUnits={(unitsRes.data || []) as ProductUnit[]}
      initialProductId={productId || ''}
    />
  );
}
