import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth';
import { formatInr } from '@/lib/format';
import TiltCard3D from '@/components/TiltCard3D';
import DashboardGallery from '@/components/admin/DashboardGallery';
import type { InventoryTransaction, Product } from '@/types/database';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, Layers, QrCode, SlidersHorizontal } from 'lucide-react';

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
    supabase.from('products').select('*').order('created_at', { ascending: false }),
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
  const lowStockCount = products.filter((p) => p.stock_quantity <= p.reorder_level).length;
  const outOfStockCount = products.filter((p) => p.stock_quantity === 0).length;
  const healthySkus = Math.max(0, totalSkus - lowStockCount);
  const stockHealthPct = totalSkus > 0 ? Math.round((healthySkus / totalSkus) * 100) : 100;

  const healthyShare = totalSkus > 0 ? Math.round((healthySkus / totalSkus) * 100) : 100;
  const lowOnlyCount = Math.max(0, lowStockCount - outOfStockCount);
  const lowShare = totalSkus > 0 ? Math.round((lowOnlyCount / totalSkus) * 100) : 0;
  const outShare = totalSkus > 0 ? Math.max(0, 100 - healthyShare - lowShare) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
            Studio Operations Overview
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mt-0.5">
            Inventory Dashboard
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/labels"
            className="px-4 py-2 rounded-full bg-[#FFFDF9]/75 hover:bg-[#FFFDF9] border border-[#D8CFC2]/75 text-xs font-semibold text-[#1C1917] transition"
          >
            Print Labels
          </Link>
          <Link
            href="/scan"
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-xs font-semibold shadow-[0_6px_18px_rgba(24,24,27,0.16)] hover:-translate-y-0.5 transition"
          >
            <QrCode className="h-3.5 w-3.5" />
            Open Scanner
          </Link>
        </div>
      </div>

      {/* Top 4 Translucent Frosted Ivory KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <TiltCard3D
          style={{ animationDelay: '0ms' }}
          className="animate-fade-up bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#78716C]">Total Inventory Value</p>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] tabular-nums mt-1.5">
                {formatInr(totalValuation)}
              </p>
            </div>
            {/* Mini Forest-Green Trend Sparkline */}
            <svg
              viewBox="0 0 64 28"
              className="w-16 h-7 shrink-0 text-[#2F6B4F]"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 22 L14 18 L24 20 L35 12 L46 14 L62 4"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="62" cy="4" r="2.5" fill="currentColor" />
            </svg>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full bg-[#E6F2EC] text-[#2F6B4F] text-[10px] font-bold">
              Live Valuation
            </span>
            <span className="text-[11px] text-[#78716C]">Across catalog</span>
          </div>
        </TiltCard3D>

        <TiltCard3D
          style={{ animationDelay: '60ms' }}
          className="animate-fade-up bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#78716C]">Active SKUs</p>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] tabular-nums mt-1.5">
                {totalSkus}
              </p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-[#F3EFE9] border border-[#D8CFC2]/75 flex items-center justify-center text-[#1C1917]">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-[#78716C]">
            <span>{healthySkus} healthy SKUs</span>
            <Link href="/products" className="font-semibold text-[#1C1917] hover:underline">
              Manage &rarr;
            </Link>
          </div>
        </TiltCard3D>

        <TiltCard3D
          style={{ animationDelay: '120ms' }}
          className="animate-fade-up bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#78716C]">Total Units</p>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] tabular-nums mt-1.5">
                {totalUnits.toLocaleString('en-IN')}
              </p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-[#E6F2EC] border border-[#2F6B4F]/20 flex items-center justify-center text-[#2F6B4F]">
              <Boxes className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-[#E6F2EC] text-[#2F6B4F] text-[10px] font-bold">
              {scansToday} scans today
            </span>
            <span className="text-[#78716C]">Single-use QR</span>
          </div>
        </TiltCard3D>

        <TiltCard3D
          style={{ animationDelay: '180ms' }}
          className="animate-fade-up bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#78716C]">Low Stock Alerts</p>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] tabular-nums mt-1.5">
                {lowStockCount}
              </p>
            </div>
            <span
              className={`h-9 w-9 rounded-xl border flex items-center justify-center ${
                lowStockCount > 0
                  ? 'bg-[#FCEFD9] border-[#B45309]/25 text-[#B45309]'
                  : 'bg-[#E6F2EC] border-[#2F6B4F]/25 text-[#2F6B4F]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                lowStockCount > 0
                  ? 'bg-[#FCEFD9] text-[#B45309]'
                  : 'bg-[#E6F2EC] text-[#2F6B4F]'
              }`}
            >
              {outOfStockCount} out of stock
            </span>
            <span className="text-[11px] text-[#78716C]">Reorder watch</span>
          </div>
        </TiltCard3D>
      </div>

      {/* Main Content Area: Live Inventory Showcase + Right Health/Activity Column */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <DashboardGallery products={products} />
        </div>

        <div className="lg:col-span-4 space-y-5">
          {/* Stock Health & Live Intake */}
          <div
            className="animate-fade-up bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-4"
            style={{ animationDelay: '220ms' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#78716C]">
                  Capacity Overview
                </p>
                <h2 className="text-base font-bold tracking-tight text-[#1C1917] mt-0.5">
                  Stock Health &amp; Live Intake
                </h2>
              </div>
              <span className="text-lg font-bold text-[#1C1917] tabular-nums">
                {stockHealthPct}%
              </span>
            </div>

            {/* Segmented Warm Espresso-to-Sand Progress Bar */}
            <div className="h-3 w-full rounded-full bg-[#EAE4DA] overflow-hidden flex gap-0.5 p-0.5">
              {healthyShare > 0 && (
                <div
                  className="h-full rounded-full bg-[#1C1917] transition-all duration-500"
                  style={{ width: `${healthyShare}%` }}
                  title={`In Stock: ${healthySkus} SKUs`}
                />
              )}
              {lowShare > 0 && (
                <div
                  className="h-full rounded-full bg-[#78716C] transition-all duration-500"
                  style={{ width: `${lowShare}%` }}
                  title={`Low Stock: ${lowOnlyCount} SKUs`}
                />
              )}
              {outShare > 0 && (
                <div
                  className="h-full rounded-full bg-[#D8CFC2] transition-all duration-500"
                  style={{ width: `${outShare}%` }}
                  title={`Out of Stock: ${outOfStockCount} SKUs`}
                />
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="rounded-xl bg-[#E6F2EC]/80 px-2 py-2">
                <p className="text-xs font-bold text-[#2F6B4F] tabular-nums">{healthySkus}</p>
                <p className="text-[10px] font-medium text-[#2F6B4F]">In Stock</p>
              </div>
              <div className="rounded-xl bg-[#FCEFD9]/85 px-2 py-2">
                <p className="text-xs font-bold text-[#B45309] tabular-nums">{lowOnlyCount}</p>
                <p className="text-[10px] font-medium text-[#B45309]">Low Stock</p>
              </div>
              <div className="rounded-xl bg-[#FDE8E8]/85 px-2 py-2">
                <p className="text-xs font-bold text-[#B91C1C] tabular-nums">{outOfStockCount}</p>
                <p className="text-[10px] font-medium text-[#B91C1C]">Out</p>
              </div>
            </div>

            <div className="pt-2 border-t border-[#D8CFC2]/65 flex items-center justify-between text-xs">
              <span className="text-[#78716C]">Today&apos;s Intake Scans</span>
              <span className="font-bold text-[#1C1917] tabular-nums">{scansToday} events</span>
            </div>
          </div>

          {/* Recent Activity Scan Feed */}
          <div
            className="animate-fade-up bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-4"
            style={{ animationDelay: '280ms' }}
          >
            <div className="flex items-center justify-between border-b border-[#D8CFC2]/65 pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#78716C]">
                  Live Audit Feed
                </p>
                <h2 className="text-base font-bold tracking-tight text-[#1C1917] mt-0.5">
                  Recent Activity
                </h2>
              </div>
              <Link
                href="/admin/logs"
                className="text-xs font-semibold text-[#1C1917] hover:text-[#B45309] transition"
              >
                All logs &rarr;
              </Link>
            </div>

            {recentTx.length === 0 ? (
              <p className="text-xs text-[#78716C] py-8 text-center">No scans logged yet</p>
            ) : (
              <ul className="divide-y divide-[#D8CFC2]/55 max-h-[420px] overflow-y-auto">
                {recentTx.map((tx) => {
                  const isIn = tx.change_amount > 0;
                  const isAdj = tx.type === 'adjustment';
                  return (
                    <li key={tx.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isIn
                              ? 'bg-[#E6F2EC] text-[#2F6B4F]'
                              : isAdj
                                ? 'bg-[#F3EFE9] text-[#78716C]'
                                : 'bg-[#FCEFD9] text-[#B45309]'
                          }`}
                        >
                          {isAdj ? (
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                          ) : isIn ? (
                            <ArrowUpRight className="h-4 w-4" />
                          ) : (
                            <ArrowDownRight className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1C1917] truncate">
                            {tx.product?.name || 'Deleted Product'}
                          </p>
                          <p className="text-[11px] font-mono text-[#78716C] truncate">
                            {tx.unit_code || tx.product?.sku || tx.product?.barcode}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                            isIn
                              ? 'bg-[#E6F2EC] text-[#2F6B4F]'
                              : 'bg-[#FCEFD9] text-[#B45309]'
                          }`}
                        >
                          {isIn ? `+${tx.change_amount}` : tx.change_amount}
                        </span>
                        <span
                          suppressHydrationWarning
                          className="block text-[10px] text-[#78716C] mt-0.5 tabular-nums"
                        >
                          {new Date(tx.created_at).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
