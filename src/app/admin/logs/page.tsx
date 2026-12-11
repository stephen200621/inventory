import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth';
import AuditLogsView from '@/components/admin/AuditLogsView';
import type { BarcodeLog, InventoryTransaction } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminLogsPage() {
  await requireAdmin();
  const supabase = await createClient();

  const [txRes, barcodeRes] = await Promise.all([
    supabase
      .from('inventory_transactions')
      .select(
        '*, product:products(id, name, sku, barcode), profile:profiles(id, full_name, email, role)'
      )
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('barcode_logs')
      .select(
        '*, product:products(id, name, sku, barcode), profile:profiles(id, full_name, email)'
      )
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  return (
    <AuditLogsView
      transactions={(txRes.data || []) as InventoryTransaction[]}
      barcodeLogs={(barcodeRes.data || []) as BarcodeLog[]}
    />
  );
}
