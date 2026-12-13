import { createClient } from '@/lib/supabase/server';

export interface TopBarMetrics {
  totalUnits: number;
  lowStockCount: number;
  scansToday: number;
}

export async function getTopBarMetrics(): Promise<TopBarMetrics> {
  const supabase = await createClient();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [productsRes, scansRes] = await Promise.all([
    supabase.from('products').select('stock_quantity, reorder_level'),
    supabase
      .from('inventory_transactions')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', startOfDay.toISOString()),
  ]);

  const rows = productsRes.data || [];
  let totalUnits = 0;
  let lowStockCount = 0;

  for (const row of rows) {
    totalUnits += Number(row.stock_quantity || 0);
    if (Number(row.stock_quantity || 0) <= Number(row.reorder_level || 0)) {
      lowStockCount++;
    }
  }

  return {
    totalUnits,
    lowStockCount,
    scansToday: scansRes.count || 0,
  };
}
