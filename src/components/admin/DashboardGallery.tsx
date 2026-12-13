'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Product } from '@/types/database';
import { formatInr } from '@/lib/format';
import TiltCard3D from '@/components/TiltCard3D';
import { Package, QrCode } from 'lucide-react';

export default function DashboardGallery({ products }: { products: Product[] }) {
  const [filter, setFilter] = useState<string>('all');

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(products.map((p) => (p.category || 'General').trim()))
    ).sort((a, b) => a.localeCompare(b));
    return unique.slice(0, 5);
  }, [products]);

  const filtered = useMemo(() => {
    if (filter === 'all') return products;
    if (filter === 'low_stock') {
      return products.filter((p) => p.stock_quantity <= p.reorder_level);
    }
    return products.filter((p) => (p.category || 'General').trim() === filter);
  }, [products, filter]);

  const displayed = filtered.slice(0, 9);

  return (
    <div
      className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 sm:p-6 space-y-5 animate-fade-up"
      style={{ animationDelay: '180ms' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#D8CFC2]/65 pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
            Catalog Overview
          </p>
          <h2 className="text-lg font-bold tracking-tight text-[#1C1917] mt-0.5">
            Live Inventory
          </h2>
        </div>

        <Link
          href="/inventory"
          className="text-xs font-semibold text-[#1C1917] hover:text-[#B45309] transition"
        >
          View all ({products.length}) &rarr;
        </Link>
      </div>

      {/* Horizontal Category Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          suppressHydrationWarning
          type="button"
          onClick={() => setFilter('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
            filter === 'all'
              ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
              : 'bg-[#FFFDF9]/75 text-[#78716C] border-[#D8CFC2]/75 hover:border-[#18181B] hover:text-[#1C1917]'
          }`}
        >
          All
        </button>

        {categories.map((cat) => (
          <button
            suppressHydrationWarning
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
              filter === cat
                ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                : 'bg-[#FFFDF9]/75 text-[#78716C] border-[#D8CFC2]/75 hover:border-[#18181B] hover:text-[#1C1917]'
            }`}
          >
            {cat}
          </button>
        ))}

        <button
          suppressHydrationWarning
          type="button"
          onClick={() => setFilter('low_stock')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
            filter === 'low_stock'
              ? 'bg-[#FCEFD9] text-[#B45309] border-[#B45309]/40'
              : 'bg-[#FFFDF9]/75 text-[#78716C] border-[#D8CFC2]/75 hover:text-[#B45309]'
          }`}
        >
          Low Stock
        </button>
      </div>

      {displayed.length === 0 ? (
        <div className="py-16 text-center rounded-xl border border-[#D8CFC2]/75 bg-[#F3EFE9]/60">
          <Package className="h-8 w-8 text-[#78716C]/50 mx-auto mb-2" />
          <p className="text-xs font-semibold text-[#78716C]">No items match this filter</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
          {displayed.map((product, idx) => {
            const target = Math.max(product.reorder_level * 4, 20);
            const pct = Math.min(100, Math.round((product.stock_quantity / target) * 100));
            const isOut = product.stock_quantity === 0;
            const isLow =
              product.stock_quantity > 0 && product.stock_quantity <= product.reorder_level;

            return (
              <TiltCard3D
                key={product.id}
                style={{ animationDelay: `${220 + idx * 45}ms` }}
                className="animate-fade-up group bg-[#FFFDF9]/68 rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.04)] flex flex-col overflow-hidden"
              >
                <div className="relative aspect-[4/3] bg-[#F3EFE9] border-b border-[#D8CFC2]/65 overflow-hidden">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#78716C]/40">
                      <Package className="h-9 w-9" />
                    </div>
                  )}

                  <span
                    className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isOut
                        ? 'bg-[#FDE8E8] text-[#B91C1C]'
                        : isLow
                          ? 'bg-[#FCEFD9] text-[#B45309]'
                          : 'bg-[#E6F2EC] text-[#2F6B4F]'
                    }`}
                  >
                    {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                  </span>
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-xs sm:text-sm text-[#1C1917] line-clamp-1">
                      {product.name}
                    </h3>
                    <p className="text-[11px] font-mono text-[#78716C] truncate mt-0.5">
                      {product.sku || product.barcode}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-bold text-[#1C1917]">
                          {formatInr(product.price)}
                        </span>
                        <span className="font-semibold text-[#78716C]">
                          {product.stock_quantity} units
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#EAE4DA] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isOut
                              ? 'bg-[#B91C1C]'
                              : isLow
                                ? 'bg-[#B45309]'
                                : 'bg-[#2F6B4F]'
                          }`}
                          style={{ width: `${Math.max(isOut ? 100 : 8, pct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#D8CFC2]/55">
                      <span className="text-[10px] font-medium text-[#78716C]">
                        {product.category || 'General'}
                      </span>
                      <Link
                        href={`/labels?productId=${encodeURIComponent(product.id)}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-[10px] font-semibold transition"
                      >
                        <QrCode className="h-3 w-3" />
                        Print QR
                      </Link>
                    </div>
                  </div>
                </div>
              </TiltCard3D>
            );
          })}
        </div>
      )}
    </div>
  );
}
