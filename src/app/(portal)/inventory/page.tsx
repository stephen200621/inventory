import { createClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth';
import InventoryView from '@/components/inventory/InventoryView';
import type { Product } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function InventoryPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const { data: products, error } = await supabase
    .from('products')
    .select('*')
    .order('updated_at', { ascending: false });

  return (
    <InventoryView
      initialProducts={(products || []) as Product[]}
      isAdmin={profile.role === 'admin'}
      loadError={error?.message || null}
    />
  );
}
