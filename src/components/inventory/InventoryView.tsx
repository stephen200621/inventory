'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Product } from '@/types/database';
import { formatInr } from '@/lib/format';
import TiltCard3D from '@/components/TiltCard3D';
import SerializedUnitsDrawer from '@/components/inventory/SerializedUnitsDrawer';
import {
  Eye,
  LayoutGrid,
  List,
  Package,
  QrCode,
  Search,
  Settings2,
} from 'lucide-react';

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
type ViewMode = 'grid' | 'table';

export default function InventoryView({
  initialProducts,
  isAdmin,
  initialQuery = '',
  loadError,
}: {
  initialProducts: Product[];
  isAdmin: boolean;
  initialQuery?: string;
  loadError: string | null;
}) {
  const [search, setSearch] = useState(initialQuery);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [activeProductForUnits, setActiveProductForUnits] = useState<Product | null>(null);

  const categories = useMemo(() => {
    const unique = new Set(initialProducts.map((p) => p.category || 'General'));
    return ['all', ...Array.from(unique).sort((a, b) => a.localeCompare(b))];
  }, [initialProducts]);

  const counts = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const p of initialProducts) {
      if (p.stock_quantity === 0) out++;
      else if (p.stock_quantity <= p.reorder_level) low++;
    }
    return { total: initialProducts.length, low, out };
  }, [initialProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialProducts.filter((p) => {
      const cat = p.category || 'General';
      if (categoryFilter !== 'all' && cat !== categoryFilter) {
        return false;
      }
      if (stockFilter === 'out_of_stock' && p.stock_quantity !== 0) {
        return false;
      }
      if (
        stockFilter === 'low_stock' &&
        (p.stock_quantity === 0 || p.stock_quantity > p.reorder_level)
      ) {
        return false;
      }
      if (stockFilter === 'in_stock' && p.stock_quantity <= p.reorder_level) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q)
      );
    });
  }, [initialProducts, search, categoryFilter, stockFilter]);

  function getStatusMeta(product: Product) {
    if (product.stock_quantity === 0) {
      return {
        label: 'Out of Stock',
        className: 'bg-[#FDE8E8] text-[#B91C1C]',
        barClass: 'bg-[#B91C1C]',
      };
    }
    if (product.stock_quantity <= product.reorder_level) {
      return {
        label: 'Low Stock',
        className: 'bg-[#FCEFD9] text-[#B45309]',
        barClass: 'bg-[#B45309]',
      };
    }
    return {
      label: 'In Stock',
      className: 'bg-[#E6F2EC] text-[#2F6B4F]',
      barClass: 'bg-[#2F6B4F]',
    };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#D8CFC2]/70 pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
            Catalog &amp; Live Stock
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mt-0.5">
            Inventory ({filteredProducts.length})
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex bg-[#FFFDF9]/75 backdrop-blur-md border border-[#D8CFC2]/75 p-1 rounded-xl">
            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === 'grid'
                  ? 'bg-[#18181B] text-[#FAF8F5]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Grid
            </button>
            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === 'table'
                  ? 'bg-[#18181B] text-[#FAF8F5]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          <Link
            href="/scan"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-xs font-semibold shadow-[0_6px_18px_rgba(24,24,27,0.16)] hover:-translate-y-0.5 transition"
          >
            <QrCode className="h-3.5 w-3.5" />
            Scan Stock
          </Link>

          {isAdmin && (
            <Link
              href="/products"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#FFFDF9]/75 hover:bg-[#FFFDF9] border border-[#D8CFC2]/75 text-[#1C1917] text-xs font-semibold transition"
            >
              <Settings2 className="h-3.5 w-3.5 text-[#78716C]" />
              Manage
            </Link>
          )}
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl border border-[#B91C1C]/25 bg-[#FDE8E8] px-4 py-3 text-xs font-medium text-[#B91C1C]">
          Failed to load inventory: {loadError}
        </div>
      )}

      <div className="space-y-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                suppressHydrationWarning
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                  active
                    ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                    : 'bg-[#FFFDF9]/70 backdrop-blur-md text-[#78716C] border-[#D8CFC2]/75 hover:border-[#18181B] hover:text-[#1C1917]'
                }`}
              >
                {cat === 'all' ? 'All Collections' : cat}
              </button>
            );
          })}
        </div>

        <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-3.5 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              suppressHydrationWarning
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product title, SKU, or master barcode..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#D8CFC2]/75 bg-[#FFFDF9]/85 text-xs font-medium text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:border-[#18181B]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: 'all', label: `All (${counts.total})` },
                { key: 'in_stock', label: 'In Stock' },
                { key: 'low_stock', label: `Low (${counts.low})` },
                { key: 'out_of_stock', label: `Out (${counts.out})` },
              ] as const
            ).map((item) => (
              <button
                suppressHydrationWarning
                key={item.key}
                type="button"
                onClick={() => setStockFilter(item.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                  stockFilter === item.key
                    ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                    : 'bg-[#FFFDF9]/75 text-[#78716C] border-[#D8CFC2]/75 hover:border-[#18181B] hover:text-[#1C1917]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredProducts.length === 0 ? (
        <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-14 text-center">
          <Package className="h-10 w-10 text-[#78716C]/45 mx-auto mb-3" />
          <h2 className="text-base font-bold text-[#1C1917]">No Matching Products</h2>
          <p className="text-xs text-[#78716C] mt-1">
            Adjust your category or stock filters to see matching items.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredProducts.map((product, idx) => {
            const status = getStatusMeta(product);
            const target = Math.max(product.reorder_level * 4, 20);
            const pct = Math.min(100, Math.round((product.stock_quantity / target) * 100));

            return (
              <TiltCard3D
                key={product.id}
                style={{ animationDelay: `${Math.min(idx, 12) * 35}ms` }}
                className="animate-fade-up group bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] flex flex-col overflow-hidden"
              >
                <div className="relative aspect-[4/3] bg-[#F3EFE9] border-b border-[#D8CFC2]/65 overflow-hidden">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#78716C]/35">
                      <Package className="h-10 w-10" />
                    </div>
                  )}

                  <span
                    className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${status.className}`}
                  >
                    {status.label}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#78716C]">
                      <span className="truncate">{product.sku || product.barcode}</span>
                      <span className="font-sans font-semibold text-[#B45309]">
                        {product.category || 'General'}
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-[#1C1917] mt-1 line-clamp-2 leading-snug">
                      {product.name}
                    </h3>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-sm font-bold text-[#1C1917]">
                          {formatInr(product.price)}
                        </span>
                        <span className="text-xs font-semibold text-[#78716C]">
                          {product.stock_quantity} units
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#EAE4DA] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${status.barClass}`}
                          style={{
                            width: `${Math.max(product.stock_quantity === 0 ? 100 : 8, pct)}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Link
                        href={`/labels?productId=${encodeURIComponent(product.id)}`}
                        className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-[11px] font-semibold transition"
                      >
                        <QrCode className="h-3 w-3" />
                        Print QRs
                      </Link>
                      <button
                        suppressHydrationWarning
                        type="button"
                        onClick={() => setActiveProductForUnits(product)}
                        className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-[#FFFDF9]/85 hover:bg-[#FFFDF9] border border-[#D8CFC2]/80 text-[#1C1917] text-[11px] font-semibold transition"
                      >
                        <Eye className="h-3 w-3 text-[#78716C]" />
                        View Units
                      </button>
                    </div>
                  </div>
                </div>
              </TiltCard3D>
            );
          })}
        </div>
      ) : (
        <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F3EFE9]/85 border-b border-[#D8CFC2]/75 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  <th className="py-3.5 px-4">Product</th>
                  <th className="py-3.5 px-4">SKU / Barcode</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4 text-right">Price (₹)</th>
                  <th className="py-3.5 px-4">Status / Qty</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8CFC2]/55 text-sm">
                {filteredProducts.map((product) => {
                  const status = getStatusMeta(product);
                  return (
                    <tr key={product.id} className="hover:bg-[#FFFDF9]/75 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {product.image_url ? (
                            <img
                              src={product.image_url}
                              alt={product.name}
                              className="h-10 w-10 rounded-lg object-cover border border-[#D8CFC2]/75 shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-lg bg-[#F3EFE9] border border-[#D8CFC2]/75 flex items-center justify-center text-[#78716C]/50 shrink-0">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                          <span className="font-semibold text-xs text-[#1C1917]">
                            {product.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#78716C]">
                        <div className="font-semibold text-[#1C1917]">{product.sku || '—'}</div>
                        <div className="text-[11px]">{product.barcode}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-[#B45309]">
                        {product.category || 'General'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-[#1C1917]">
                        {formatInr(product.price)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${status.className}`}
                          >
                            {status.label}
                          </span>
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#1C1917]">
                            {product.stock_quantity}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            suppressHydrationWarning
                            type="button"
                            onClick={() => setActiveProductForUnits(product)}
                            className="px-3 py-1.5 rounded-lg border border-[#D8CFC2]/80 bg-[#FFFDF9]/80 hover:border-[#18181B] text-[#1C1917] text-[11px] font-semibold"
                          >
                            View Units
                          </button>
                          <Link
                            href={`/labels?productId=${encodeURIComponent(product.id)}`}
                            className="px-3 py-1.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-[11px] font-semibold"
                          >
                            Print QRs
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SerializedUnitsDrawer
        product={activeProductForUnits}
        onClose={() => setActiveProductForUnits(null)}
      />
    </div>
  );
}
