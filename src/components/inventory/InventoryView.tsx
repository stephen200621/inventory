'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Product } from '@/types/database';
import {
  AlertTriangle,
  Barcode,
  Boxes,
  Filter,
  Package,
  PackageCheck,
  PackageX,
  QrCode,
  Search,
  Settings2,
} from 'lucide-react';

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

export default function InventoryView({
  initialProducts,
  isAdmin,
  loadError,
}: {
  initialProducts: Product[];
  isAdmin: boolean;
  loadError: string | null;
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');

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
      if (categoryFilter !== 'all' && p.category !== categoryFilter) {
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
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [initialProducts, search, categoryFilter, stockFilter]);

  function renderStockBadge(product: Product) {
    if (product.stock_quantity === 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
          <PackageX className="h-3.5 w-3.5" />
          Out of Stock (0)
        </span>
      );
    }
    if (product.stock_quantity <= product.reorder_level) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5" />
          Low: {product.stock_quantity}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-100 text-teal-800">
        <PackageCheck className="h-3.5 w-3.5" />
        In Stock: {product.stock_quantity}
      </span>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Inventory Catalog
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search live stock quantities, inspect SKUs, and print product barcode labels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/scan"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold shadow-xs transition"
          >
            <QrCode className="h-4 w-4" />
            Open Stock Scanner
          </Link>
          {isAdmin && (
            <Link
              href="/admin/products"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-xs transition"
            >
              <Settings2 className="h-4 w-4" />
              Manage Products
            </Link>
          )}
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          Failed to load inventory: {loadError}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setStockFilter('all')}
          className={`text-left p-4 rounded-xl border transition ${
            stockFilter === 'all'
              ? 'bg-white border-teal-500 ring-2 ring-teal-500/20'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Total SKUs
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{counts.total}</p>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter('low_stock')}
          className={`text-left p-4 rounded-xl border transition ${
            stockFilter === 'low_stock'
              ? 'bg-white border-amber-500 ring-2 ring-amber-500/20'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            Low Stock
          </p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{counts.low}</p>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter('out_of_stock')}
          className={`text-left p-4 rounded-xl border transition ${
            stockFilter === 'out_of_stock'
              ? 'bg-white border-rose-500 ring-2 ring-rose-500/20'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">
            Out of Stock
          </p>
          <p className="text-2xl font-bold text-rose-600 mt-1">{counts.out}</p>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, SKU, barcode, or category..."
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
          />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap gap-3">
          <div className="relative flex-1 sm:flex-initial">
            <Filter className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full sm:w-44 pl-9 pr-8 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
          </div>

          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as StockFilter)}
            className="flex-1 sm:flex-initial sm:w-40 px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="all">All Stock Levels</option>
            <option value="in_stock">Healthy Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
        </div>
      </div>

      {/* Results */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
          <Boxes className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-800">No matching products</h2>
          <p className="text-sm text-slate-500 mt-1">
            Try clearing your filters or{' '}
            {isAdmin ? 'add a product from Product Management or Scan.' : 'scanning a barcode.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-4">Product</th>
                    <th className="py-3.5 px-4">SKU / Barcode</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4 text-right">Unit Price</th>
                    <th className="py-3.5 px-4">Stock Level</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredProducts.map((product) => (
                    <tr key={product.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          {product.image_url ? (
                            <img
                              src={product.image_url}
                              alt={product.name}
                              className="h-11 w-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                            />
                          ) : (
                            <div className="h-11 w-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                              <Package className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate max-w-xs">
                              {product.name}
                            </p>
                            {product.description && (
                              <p className="text-xs text-slate-500 truncate max-w-xs">
                                {product.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                        <div className="font-semibold text-slate-800">{product.sku}</div>
                        <div className="text-slate-500">{product.barcode}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700">
                          {product.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-800 tabular-nums">
                        ${Number(product.price).toFixed(2)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col items-start gap-0.5">
                          {renderStockBadge(product)}
                          <span className="text-[11px] text-slate-400 pl-1">
                            Reorder at ≤ {product.reorder_level}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/barcodes?productId=${encodeURIComponent(product.id)}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                            title="Print Barcode Label"
                          >
                            <Barcode className="h-3.5 w-3.5" />
                            Label
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredProducts.map((product) => (
              <div
                key={product.id}
                className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="h-14 w-14 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                      <Package className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 text-sm leading-snug">
                        {product.name}
                      </h3>
                      <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                        ${Number(product.price).toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-500 mt-0.5">
                      {product.sku} · {product.barcode}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {renderStockBadge(product)}
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {product.category}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-400">
                    Reorder level: {product.reorder_level}
                  </span>
                  <Link
                    href={`/barcodes?productId=${encodeURIComponent(product.id)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <Barcode className="h-3.5 w-3.5" />
                    Print Label
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
