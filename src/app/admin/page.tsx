import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth';
import { formatInr } from '@/lib/format';
import type { InventoryTransaction, Product } from '@/types/database';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Package,
  QrCode,
  SlidersHorizontal,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

function getStartOfTodayIso(): string {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now.toISOString();
}

export default async function AdminDashboardPage() {
  await requireAdmin();
  const supabase = await createClient();

  const startOfToday = getStartOfTodayIso();

  const [productsRes, recentTxRes, scansTodayRes] = await Promise.all([
    supabase.from('products').select('*').order('stock_quantity', { ascending: true }),
    supabase
      .from('inventory_transactions')
      .select(
        '*, product:products(id, name, sku, barcode), profile:profiles(id, full_name, email, role)'
      )
      .order('created_at', { ascending: false })
      .limit(12),
    supabase
      .from('inventory_transactions')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', startOfToday),
  ]);

  const products = (productsRes.data || []) as Product[];
  const recentTx = (recentTxRes.data || []) as InventoryTransaction[];
  const scansToday = scansTodayRes.count || 0;

  const totalSkus = products.length;
  const totalUnits = products.reduce((sum, p) => sum + p.stock_quantity, 0);
  const totalValuation = products.reduce(
    (sum, p) => sum + Number(p.price) * p.stock_quantity,
    0
  );
  const lowStockProducts = products.filter((p) => p.stock_quantity <= p.reorder_level);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-500">
            OPERATIONS CONTROL CENTER
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight uppercase text-[#0A0A0A] mt-1">
            ADMIN DASHBOARD
          </h1>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/scan"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-extrabold uppercase tracking-[0.1em] transition"
          >
            <QrCode className="h-3.5 w-3.5" />
            OPEN SCANNER
          </Link>
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white hover:bg-neutral-100 border border-[#E5E5E5] text-[#0A0A0A] text-xs font-extrabold uppercase tracking-[0.08em] transition"
          >
            <Package className="h-3.5 w-3.5" />
            MANAGE CATALOG
          </Link>
        </div>
      </div>

      {/* 4-Card Monochrome KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-md border border-[#E5E5E5] p-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500">
            TOTAL SKUS
          </p>
          <p className="text-4xl font-extrabold tracking-tight text-[#0A0A0A] tabular-nums mt-2">
            {totalSkus}
          </p>
          <p className="text-xs font-semibold text-neutral-500 mt-2 tabular-nums">
            {totalUnits.toLocaleString()} TOTAL UNITS IN STOCK
          </p>
        </div>

        <div className="bg-white rounded-md border border-[#E5E5E5] p-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500">
            INVENTORY VALUE
          </p>
          <p className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0A0A0A] tabular-nums mt-2 truncate">
            {formatInr(totalValuation)}
          </p>
          <p className="text-xs font-semibold text-neutral-500 mt-2">
            VALUATION ACROSS ALL DROPS
          </p>
        </div>

        <div className="bg-white rounded-md border border-[#E5E5E5] p-6">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500">
              LOW STOCK ALERTS
            </p>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                lowStockProducts.length > 0 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
              }`}
            />
          </div>
          <p className="text-4xl font-extrabold tracking-tight text-[#0A0A0A] tabular-nums mt-2">
            {lowStockProducts.length}
          </p>
          <p className="text-xs font-semibold text-neutral-500 mt-2">
            AT OR BELOW REORDER THRESHOLD
          </p>
        </div>

        <div className="bg-white rounded-md border border-[#E5E5E5] p-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500">
            TODAY&apos;S SCANS
          </p>
          <p className="text-4xl font-extrabold tracking-tight text-[#0A0A0A] tabular-nums mt-2">
            {scansToday}
          </p>
          <Link
            href="/admin/logs"
            className="text-xs font-extrabold uppercase tracking-wider text-[#0A0A0A] hover:underline mt-2 inline-block"
          >
            VIEW AUDIT LOGS &rarr;
          </Link>
        </div>
      </div>

      {/* Low Stock Visual Cards + Live Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Low Stock Visual Cards */}
        <div className="lg:col-span-5 bg-white rounded-md border border-[#E5E5E5] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between">
            <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
              LOW STOCK WATCHLIST
            </h2>
            <Link
              href="/inventory"
              className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500 hover:text-[#0A0A0A]"
            >
              ALL SKUS &rarr;
            </Link>
          </div>

          {lowStockProducts.length === 0 ? (
            <div className="p-10 text-center text-xs font-semibold uppercase tracking-wider text-neutral-400">
              ALL PRODUCTS ABOVE REORDER LEVEL
            </div>
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 max-h-[440px] overflow-y-auto">
              {lowStockProducts.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-sm border border-[#E5E5E5] bg-[#F6F6F6] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-12 w-12 rounded-sm object-cover border border-[#E5E5E5] shrink-0 bg-white"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-sm bg-white border border-[#E5E5E5] flex items-center justify-center text-neutral-300 shrink-0">
                        <Package className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-extrabold uppercase tracking-tight text-xs text-[#0A0A0A] truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] font-mono text-neutral-500">
                        {item.sku || item.barcode} · {formatInr(item.price)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tabular-nums ${
                        item.stock_quantity === 0
                          ? 'bg-[#EF4444] text-white'
                          : 'bg-[#F59E0B] text-black'
                      }`}
                    >
                      {item.stock_quantity} LEFT
                    </span>
                    <Link
                      href={`/barcodes?productId=${encodeURIComponent(item.id)}`}
                      className="block text-[10px] font-bold uppercase tracking-wider text-[#0A0A0A] hover:underline"
                    >
                      PRINT QRS
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live Activity Feed */}
        <div className="lg:col-span-7 bg-white rounded-md border border-[#E5E5E5] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E5E5] flex items-center justify-between">
            <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#0A0A0A]" />
              LIVE SCAN &amp; MOVEMENT FEED
            </h2>
            <Link
              href="/admin/logs"
              className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500 hover:text-[#0A0A0A]"
            >
              FULL LEDGER &rarr;
            </Link>
          </div>

          {recentTx.length === 0 ? (
            <div className="p-10 text-center text-xs font-semibold uppercase tracking-wider text-neutral-400">
              NO STOCK MOVEMENTS RECORDED YET
            </div>
          ) : (
            <ul className="divide-y divide-[#E5E5E5] max-h-[440px] overflow-y-auto">
              {recentTx.map((tx) => (
                <li
                  key={tx.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F6F6F6]/60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-sm flex items-center justify-center shrink-0 ${
                        tx.change_amount > 0
                          ? 'bg-[#10B981] text-white'
                          : tx.type === 'adjustment'
                            ? 'bg-[#F6F6F6] border border-[#E5E5E5] text-[#0A0A0A]'
                            : 'bg-[#0A0A0A] text-white'
                      }`}
                    >
                      {tx.type === 'adjustment' ? (
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      ) : tx.change_amount > 0 ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : (
                        <ArrowDownRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-extrabold uppercase tracking-tight text-xs text-[#0A0A0A] truncate">
                          {tx.product?.name || 'Deleted Product'}
                        </p>
                        {tx.unit_code && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-sm bg-[#F6F6F6] border border-[#E5E5E5] text-neutral-700 shrink-0">
                            {tx.unit_code}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                        {tx.profile?.full_name || tx.profile?.email || 'Operator'} ·{' '}
                        <span className="uppercase font-semibold">{tx.type.replace('_', ' ')}</span>
                        {tx.note ? ` · ${tx.note}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-extrabold text-sm tabular-nums ${
                        tx.change_amount > 0 ? 'text-[#10B981]' : 'text-[#0A0A0A]'
                      }`}
                    >
                      {tx.change_amount > 0 ? `+${tx.change_amount}` : tx.change_amount}
                    </span>
                    <span className="block text-[10px] font-mono text-neutral-400">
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
