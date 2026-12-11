import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth';
import ProductsManager from '@/components/admin/ProductsManager';
import type { Product } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminProductsPage() {
  await requireAdmin();
  const supabase = await createClient();

  const { data: products } = await supabase
    .from('products')
    .select('*')
    .order('created_at', { ascending: false });

  return <ProductsManager initialProducts={(products || []) as Product[]} />;
}
