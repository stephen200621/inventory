'use client';

import { useEffect, useMemo, useState } from 'react';
import type { InventoryUnit, Product } from '@/types/database';
import { formatInr } from '@/lib/format';
import { Loader2, Lock, QrCode, Search, X } from 'lucide-react';
import Link from 'next/link';

function SerializedUnitsPanel({
  product,
  onClose,
}: {
  product: Product;
  onClose: () => void;
}) {
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'generated' | 'in_stock' | 'stocked_out'
  >('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;

    async function loadUnits() {
      try {
        const res = await fetch(`/api/units?productId=${encodeURIComponent(product.id)}`);
        const data = (await res.json()) as { units?: InventoryUnit[]; error?: string };
        if (!active) return;
        if (!res.ok) {
          setErrorMsg(data.error || 'Failed to load serialized units');
          setUnits([]);
          return;
        }
        setUnits(data.units || []);
      } catch {
        if (active) setErrorMsg('Network error loading units');
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadUnits();

    return () => {
      active = false;
    };
  }, [product.id]);

  const counts = useMemo(() => {
    let generated = 0;
    let inStock = 0;
    let stockedOut = 0;
    for (const u of units) {
      if (u.status === 'generated') generated++;
      else if (u.status === 'in_stock') inStock++;
      else stockedOut++;
    }
    return { generated, inStock, stockedOut };
  }, [units]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return units.filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return u.unit_code.toLowerCase().includes(q);
    });
  }, [units, statusFilter, query]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/25 backdrop-blur-xs">
      <div className="absolute inset-0" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-lg bg-[#FAF7F2]/95 backdrop-blur-xl h-full border-l border-[#D8CFC2]/80 flex flex-col text-[#1C1917] shadow-2xl">
        <div className="px-6 py-5 border-b border-[#D8CFC2]/75 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
              Serialized Label Ledger
            </p>
            <h2 className="text-lg font-bold tracking-tight text-[#1C1917] truncate mt-0.5">
              {product.name}
            </h2>
            <p className="text-xs font-mono text-[#78716C] mt-0.5">
              SKU: {product.sku || '—'} · {formatInr(product.price)} · {product.stock_quantity} in
              stock
            </p>
          </div>
          <button
            suppressHydrationWarning
            type="button"
            onClick={onClose}
            className="p-2 border border-[#D8CFC2]/80 bg-[#FFFDF9] rounded-xl text-[#78716C] hover:text-[#1C1917]"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-4 bg-[#FFFDF9]/65 border-b border-[#D8CFC2]/75 space-y-3">
          <div className="grid grid-cols-4 gap-2">
            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`p-2 rounded-xl border text-left transition ${
                statusFilter === 'all'
                  ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                  : 'bg-[#FFFDF9]/80 text-[#1C1917] border-[#D8CFC2]/80'
              }`}
            >
              <div className="text-[10px] font-semibold opacity-75">All</div>
              <div className="text-sm font-bold tabular-nums">{units.length}</div>
            </button>

            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setStatusFilter('generated')}
              className={`p-2 rounded-xl border text-left transition ${
                statusFilter === 'generated'
                  ? 'bg-[#FCEFD9] text-[#B45309] border-[#B45309]/40'
                  : 'bg-[#FFFDF9]/80 text-[#1C1917] border-[#D8CFC2]/80'
              }`}
            >
              <div className="text-[10px] font-semibold opacity-80">Printed</div>
              <div className="text-sm font-bold tabular-nums">{counts.generated}</div>
            </button>

            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setStatusFilter('in_stock')}
              className={`p-2 rounded-xl border text-left transition ${
                statusFilter === 'in_stock'
                  ? 'bg-[#E6F2EC] text-[#2F6B4F] border-[#2F6B4F]/40'
                  : 'bg-[#FFFDF9]/80 text-[#1C1917] border-[#D8CFC2]/80'
              }`}
            >
              <div className="text-[10px] font-semibold opacity-80">In Stock</div>
              <div className="text-sm font-bold tabular-nums">{counts.inStock}</div>
            </button>

            <button
              suppressHydrationWarning
              type="button"
              onClick={() => setStatusFilter('stocked_out')}
              className={`p-2 rounded-xl border text-left transition ${
                statusFilter === 'stocked_out'
                  ? 'bg-[#FDE8E8] text-[#B91C1C] border-[#B91C1C]/40'
                  : 'bg-[#FFFDF9]/80 text-[#1C1917] border-[#D8CFC2]/80'
              }`}
            >
              <div className="text-[10px] font-semibold opacity-80">Used</div>
              <div className="text-sm font-bold tabular-nums">{counts.stockedOut}</div>
            </button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              suppressHydrationWarning
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by unique unit code..."
              className="w-full pl-9 pr-3 py-2 bg-[#FFFDF9] border border-[#D8CFC2]/80 rounded-xl font-mono text-xs text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:border-[#18181B]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-[#78716C] text-xs font-semibold gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-[#1C1917]" />
              Loading serialized labels...
            </div>
          ) : errorMsg ? (
            <div className="p-4 rounded-xl border border-[#B91C1C]/30 bg-[#FDE8E8] text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <QrCode className="h-8 w-8 text-[#78716C]/45 mx-auto" />
              <p className="text-xs font-semibold text-[#1C1917]">No serialized labels found</p>
              <p className="text-xs text-[#78716C] max-w-xs mx-auto">
                Click Print Unique QRs below to mint single-use serialized tags for this item.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#D8CFC2]/60">
              {filtered.map((unit) => (
                <li key={unit.id} className="py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[#1C1917] break-all">
                      {unit.unit_code}
                    </p>
                    <p suppressHydrationWarning className="text-[11px] text-[#78716C] mt-1">
                      Generated: {new Date(unit.created_at).toLocaleString()}
                    </p>
                    {unit.stocked_in_at && (
                      <p
                        suppressHydrationWarning
                        className="text-[11px] text-[#2F6B4F] font-medium mt-0.5"
                      >
                        In: {new Date(unit.stocked_in_at).toLocaleString()}
                      </p>
                    )}
                    {unit.stocked_out_at && (
                      <p
                        suppressHydrationWarning
                        className="text-[11px] text-[#B91C1C] font-medium mt-0.5"
                      >
                        Out: {new Date(unit.stocked_out_at).toLocaleString()}
                      </p>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      unit.status === 'in_stock'
                        ? 'bg-[#E6F2EC] text-[#2F6B4F]'
                        : unit.status === 'generated'
                          ? 'bg-[#FCEFD9] text-[#B45309]'
                          : 'bg-[#FDE8E8] text-[#B91C1C]'
                    }`}
                  >
                    {unit.status === 'stocked_out' && <Lock className="h-2.5 w-2.5" />}
                    {unit.status === 'in_stock'
                      ? 'In Stock'
                      : unit.status === 'generated'
                        ? 'Generated'
                        : 'Stocked Out'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#D8CFC2]/75 bg-[#FFFDF9]/85 flex items-center justify-between gap-3">
          <Link
            href={`/labels?productId=${encodeURIComponent(product.id)}`}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-xs font-semibold rounded-full shadow-[0_6px_18px_rgba(24,24,27,0.16)] transition"
          >
            <QrCode className="h-3.5 w-3.5" />
            Print Unique QRs
          </Link>
        </div>
      </aside>
    </div>
  );
}

export default function SerializedUnitsDrawer({
  product,
  onClose,
}: {
  product: Product | null;
  onClose: () => void;
}) {
  if (!product) return null;
  return <SerializedUnitsPanel key={product.id} product={product} onClose={onClose} />;
}
