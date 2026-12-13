'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Product } from '@/types/database';
import { formatInr } from '@/lib/format';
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
        label: 'OUT OF STOCK',
        className: 'bg-[#EF4444] text-white',
      };
    }
    if (product.stock_quantity <= product.reorder_level) {
      return {
        label: 'LOW STOCK',
        className: 'bg-[#F59E0B] text-black',
      };
    }
    return {
      label: 'IN STOCK',
      className: 'bg-[#10B981] text-white',
    };
  }

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-500">
            LIVE DROP &amp; STOCK CATALOG
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight uppercase text-[#0A0A0A] mt-1">
            INVENTORY ({filteredProducts.length})
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex bg-white border border-[#E5E5E5] p-1 rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[11px] font-bold uppercase tracking-wider transition ${
                viewMode === 'grid'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'text-neutral-500 hover:text-[#0A0A0A]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[11px] font-bold uppercase tracking-wider transition ${
                viewMode === 'table'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'text-neutral-500 hover:text-[#0A0A0A]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          <Link
            href="/scan"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-extrabold uppercase tracking-[0.1em] transition"
          >
            <QrCode className="h-3.5 w-3.5" />
            SCAN STOCK
          </Link>

          {isAdmin && (
            <Link
              href="/admin/products"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white hover:bg-neutral-100 border border-[#E5E5E5] text-[#0A0A0A] text-xs font-extrabold uppercase tracking-[0.08em] transition"
            >
              <Settings2 className="h-3.5 w-3.5" />
              MANAGE
            </Link>
          )}
        </div>
      </div>

      {loadError && (
        <div className="rounded-md border border-[#EF4444] bg-red-50 px-4 py-3 text-xs font-semibold text-red-900">
          Failed to load inventory: {loadError}
        </div>
      )}

      {/* Horizontal Category Filter Pills + Search & Stock Controls */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-4 py-2 rounded-full text-xs font-extrabold uppercase tracking-[0.08em] whitespace-nowrap border transition ${
                  active
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-white text-[#0A0A0A] border-[#E5E5E5] hover:border-[#0A0A0A]'
                }`}
              >
                {cat === 'all' ? 'ALL DROPS' : cat}
              </button>
            );
          })}
        </div>

        <div className="bg-white rounded-md border border-[#E5E5E5] p-3.5 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product title, SKU, or master barcode..."
              className="w-full pl-10 pr-4 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-xs font-semibold focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: 'all', label: `ALL (${counts.total})` },
                { key: 'in_stock', label: 'IN STOCK' },
                { key: 'low_stock', label: `LOW (${counts.low})` },
                { key: 'out_of_stock', label: `OUT (${counts.out})` },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setStockFilter(item.key)}
                className={`px-3 py-2 rounded-md text-[11px] font-extrabold uppercase tracking-wider border transition ${
                  stockFilter === item.key
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-[#F6F6F6] text-neutral-700 border-[#E5E5E5] hover:border-[#0A0A0A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white rounded-md border border-[#E5E5E5] p-14 text-center">
          <Package className="h-10 w-10 text-neutral-300 mx-auto mb-3" />
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#0A0A0A]">
            NO MATCHING PRODUCTS
          </h2>
          <p className="text-xs text-neutral-500 mt-1">
            Adjust your category or stock filters to see matching items.
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        /* Visual Streetwear Product Card Grid (2 cols mobile / 4 cols desktop) */
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {filteredProducts.map((product) => {
            const status = getStatusMeta(product);
            return (
              <div
                key={product.id}
                className="group bg-white rounded-md border border-[#E5E5E5] hover:border-[#0A0A0A] transition flex flex-col overflow-hidden"
              >
                {/* 1:1 Image Container */}
                <div className="relative aspect-square bg-[#F6F6F6] border-b border-[#E5E5E5] overflow-hidden">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-neutral-300">
                      <Package className="h-10 w-10" />
                    </div>
                  )}

                  {/* Top-left Functional Status Pill */}
                  <span
                    className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-[0.08em] ${status.className}`}
                  >
                    {status.label}
                  </span>
                </div>

                {/* Product Metadata */}
                <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-neutral-500">
                      <span className="truncate">{product.sku || product.barcode}</span>
                      <span className="uppercase font-sans font-bold">
                        {product.category || 'General'}
                      </span>
                    </div>
                    <h3 className="font-extrabold uppercase tracking-tight text-xs sm:text-sm text-[#0A0A0A] mt-1 line-clamp-2 leading-snug">
                      {product.name}
                    </h3>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-[#E5E5E5]">
                      <span className="text-sm sm:text-base font-extrabold text-[#0A0A0A] tabular-nums">
                        {formatInr(product.price)}
                      </span>
                      <span className="text-xs font-bold uppercase tracking-wider text-neutral-600 tabular-nums">
                        {product.stock_quantity} UNITS
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <Link
                        href={`/barcodes?productId=${encodeURIComponent(product.id)}`}
                        className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-sm bg-[#0A0A0A] hover:bg-neutral-800 text-white text-[10px] font-extrabold uppercase tracking-wider transition"
                      >
                        <QrCode className="h-3 w-3" />
                        Print QRs
                      </Link>
                      <button
                        type="button"
                        onClick={() => setActiveProductForUnits(product)}
                        className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-sm bg-[#F6F6F6] hover:bg-neutral-200 border border-[#E5E5E5] text-[#0A0A0A] text-[10px] font-extrabold uppercase tracking-wider transition"
                      >
                        <Eye className="h-3 w-3" />
                        View Units
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Compact Table View */
        <div className="bg-white rounded-md border border-[#E5E5E5] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F6F6] border-b border-[#E5E5E5] text-[10px] font-extrabold uppercase tracking-[0.12em] text-neutral-500">
                  <th className="py-3.5 px-4">Product</th>
                  <th className="py-3.5 px-4">SKU / Barcode</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4 text-right">Price (₹)</th>
                  <th className="py-3.5 px-4">Status / Qty</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] text-sm">
                {filteredProducts.map((product) => {
                  const status = getStatusMeta(product);
                  return (
                    <tr key={product.id} className="hover:bg-[#F6F6F6]/70 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {product.image_url ? (
                            <img
                              src={product.image_url}
                              alt={product.name}
                              className="h-10 w-10 rounded-sm object-cover border border-[#E5E5E5] shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-sm bg-[#F6F6F6] border border-[#E5E5E5] flex items-center justify-center text-neutral-400 shrink-0">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                          <span className="font-extrabold uppercase tracking-tight text-xs text-[#0A0A0A]">
                            {product.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-neutral-600">
                        <div className="font-bold text-[#0A0A0A]">{product.sku || '—'}</div>
                        <div className="text-[11px]">{product.barcode}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-bold uppercase text-neutral-600">
                        {product.category || 'General'}
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold tabular-nums text-[#0A0A0A]">
                        {formatInr(product.price)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase ${status.className}`}
                          >
                            {status.label}
                          </span>
                          <span className="font-mono text-xs font-bold tabular-nums">
                            {product.stock_quantity}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveProductForUnits(product)}
                            className="px-2.5 py-1.5 rounded-sm border border-[#E5E5E5] hover:border-[#0A0A0A] text-[10px] font-extrabold uppercase tracking-wider"
                          >
                            View Units
                          </button>
                          <Link
                            href={`/barcodes?productId=${encodeURIComponent(product.id)}`}
                            className="px-2.5 py-1.5 rounded-sm bg-[#0A0A0A] text-white text-[10px] font-extrabold uppercase tracking-wider"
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
