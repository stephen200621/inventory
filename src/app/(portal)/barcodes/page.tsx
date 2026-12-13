import { createClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth';
import BarcodeGenerator from '@/components/barcodes/BarcodeGenerator';
import type { Product } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function BarcodesPage({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string }>;
}) {
  await requireAuth();
  const { productId } = await searchParams;
  const supabase = await createClient();

  const { data: products } = await supabase
    .from('products')
    .select('*')
    .order('name', { ascending: true });

  return (
    <BarcodeGenerator
      products={(products || []) as Product[]}
      initialProductId={productId || ''}
    />
  );
}
