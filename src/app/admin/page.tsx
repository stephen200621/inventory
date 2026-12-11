import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth';
import type { InventoryTransaction, Product } from '@/types/database';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Barcode,
  Boxes,
  DollarSign,
  Package,
  QrCode,
  SlidersHorizontal,
  Users,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

function get24HoursAgoIso(): string {
  return new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
}

export default async function AdminDashboardPage() {
  await requireAdmin();
  const supabase = await createClient();

  const since24h = get24HoursAgoIso();

  const [productsRes, recentTxRes, scans24hRes, usersRes] = await Promise.all([
    supabase.from('products').select('*').order('stock_quantity', { ascending: true }),
    supabase
      .from('inventory_transactions')
      .select(
        '*, product:products(id, name, sku, barcode), profile:profiles(id, full_name, email, role)'
      )
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('inventory_transactions')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', since24h),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('is_active', true),
  ]);

  const products = (productsRes.data || []) as Product[];
  const recentTx = (recentTxRes.data || []) as InventoryTransaction[];
  const scansLast24h = scans24hRes.count || 0;
  const activeUsers = usersRes.count || 0;

  const totalSkus = products.length;
  const totalUnits = products.reduce((sum, p) => sum + p.stock_quantity, 0);
  const totalValuation = products.reduce(
    (sum, p) => sum + Number(p.price) * p.stock_quantity,
    0
  );
  const lowStockProducts = products.filter((p) => p.stock_quantity <= p.reorder_level);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Operations Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time KPIs, reorder alerts, and recent inventory movements.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/scan"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold shadow-xs transition"
          >
            <QrCode className="h-4 w-4" />
            Stock Scanner
          </Link>
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-xs transition"
          >
            <Package className="h-4 w-4" />
            Manage Products
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Total SKUs</span>
            <Boxes className="h-4 w-4 text-teal-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{totalSkus}</p>
          <p className="text-xs text-slate-500 mt-1">{totalUnits.toLocaleString()} total units</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Inventory Value</span>
            <DollarSign className="h-4 w-4 text-teal-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            ${totalValuation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-xs text-slate-500 mt-1">Across all active SKUs</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-amber-700">
            <span className="text-xs font-semibold uppercase tracking-wider">Low-Stock Alerts</span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-2">{lowStockProducts.length}</p>
          <p className="text-xs text-slate-500 mt-1">At or below reorder level</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Scans (24h)</span>
            <Activity className="h-4 w-4 text-teal-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{scansLast24h}</p>
          <p className="text-xs text-slate-500 mt-1">Stock movements logged</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Team</span>
            <Users className="h-4 w-4 text-teal-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{activeUsers}</p>
          <Link
            href="/admin/users"
            className="text-xs text-teal-700 hover:underline mt-1 inline-block font-medium"
          >
            Manage staff &rarr;
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Low Stock Alerts */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Low-Stock Alerts
            </h2>
            <Link
              href="/inventory"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              View All
            </Link>
          </div>

          {lowStockProducts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              All products are above their reorder thresholds.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {lowStockProducts.slice(0, 10).map((item) => (
                <li
                  key={item.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs font-mono text-slate-500">
                      {item.sku} · Reorder ≤ {item.reorder_level}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        item.stock_quantity === 0
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.stock_quantity} left
                    </span>
                    <Link
                      href={`/barcodes?productId=${encodeURIComponent(item.id)}`}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                      title="Print Barcode"
                    >
                      <Barcode className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Scans / Transactions */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <Activity className="h-4 w-4 text-teal-600" />
              Recent Stock Movements
            </h2>
            <Link
              href="/admin/logs"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Full Audit Log
            </Link>
          </div>

          {recentTx.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No stock transactions recorded yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {recentTx.map((tx) => (
                <li
                  key={tx.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                        tx.change_amount > 0
                          ? 'bg-teal-100 text-teal-700'
                          : tx.type === 'adjustment'
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {tx.type === 'adjustment' ? (
                        <SlidersHorizontal className="h-4 w-4" />
                      ) : tx.change_amount > 0 ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : (
                        <ArrowDownRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-900 truncate">
                        {tx.product?.name || 'Deleted Product'}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {tx.profile?.full_name || tx.profile?.email || 'Operator'} ·{' '}
                        <span className="capitalize">{tx.type.replace('_', ' ')}</span>
                        {tx.note ? ` · ${tx.note}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-bold text-sm tabular-nums ${
                        tx.change_amount > 0 ? 'text-teal-700' : 'text-rose-700'
                      }`}
                    >
                      {tx.change_amount > 0 ? `+${tx.change_amount}` : tx.change_amount}
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      {new Date(tx.created_at).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
