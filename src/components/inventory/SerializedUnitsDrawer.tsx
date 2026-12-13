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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
      <div className="absolute inset-0" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-lg bg-white h-full border-l border-[#E5E5E5] flex flex-col">
        <div className="px-6 py-5 border-b border-[#E5E5E5] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500">
              SERIALIZED LABEL LEDGER
            </p>
            <h2 className="text-lg font-extrabold uppercase tracking-tight text-[#0A0A0A] truncate mt-0.5">
              {product.name}
            </h2>
            <p className="text-xs font-mono text-neutral-500 mt-0.5">
              SKU: {product.sku || '—'} · {formatInr(product.price)} · {product.stock_quantity} IN
              STOCK
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 border border-[#E5E5E5] rounded-md text-neutral-600 hover:text-[#0A0A0A] hover:border-[#0A0A0A]"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-4 bg-[#F6F6F6] border-b border-[#E5E5E5] space-y-3">
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`p-2 rounded-sm border text-left transition ${
                statusFilter === 'all'
                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                  : 'bg-white text-[#0A0A0A] border-[#E5E5E5]'
              }`}
            >
              <div className="text-[9px] font-bold uppercase tracking-wider opacity-70">All</div>
              <div className="text-sm font-extrabold tabular-nums">{units.length}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('generated')}
              className={`p-2 rounded-sm border text-left transition ${
                statusFilter === 'generated'
                  ? 'bg-[#F59E0B] text-black border-[#F59E0B]'
                  : 'bg-white text-[#0A0A0A] border-[#E5E5E5]'
              }`}
            >
              <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">
                Printed
              </div>
              <div className="text-sm font-extrabold tabular-nums">{counts.generated}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('in_stock')}
              className={`p-2 rounded-sm border text-left transition ${
                statusFilter === 'in_stock'
                  ? 'bg-[#10B981] text-white border-[#10B981]'
                  : 'bg-white text-[#0A0A0A] border-[#E5E5E5]'
              }`}
            >
              <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">
                In Stock
              </div>
              <div className="text-sm font-extrabold tabular-nums">{counts.inStock}</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('stocked_out')}
              className={`p-2 rounded-sm border text-left transition ${
                statusFilter === 'stocked_out'
                  ? 'bg-[#EF4444] text-white border-[#EF4444]'
                  : 'bg-white text-[#0A0A0A] border-[#E5E5E5]'
              }`}
            >
              <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">
                Used
              </div>
              <div className="text-sm font-extrabold tabular-nums">{counts.stockedOut}</div>
            </button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by unique unit code..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-[#E5E5E5] rounded-md font-mono text-xs focus:outline-none focus:border-[#0A0A0A]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-neutral-500 text-xs font-semibold uppercase tracking-wider gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-[#0A0A0A]" />
              Loading serialized labels...
            </div>
          ) : errorMsg ? (
            <div className="p-4 rounded-md border border-rose-300 bg-rose-50 text-xs text-rose-800">
              {errorMsg}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <QrCode className="h-8 w-8 text-neutral-300 mx-auto" />
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                No serialized labels found
              </p>
              <p className="text-xs text-neutral-400 max-w-xs mx-auto">
                Click Print Unique QRs below to mint single-use serialized tags for this item.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E5E5E5]">
              {filtered.map((unit) => (
                <li key={unit.id} className="py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-extrabold text-[#0A0A0A] break-all">
                      {unit.unit_code}
                    </p>
                    <p className="text-[11px] text-neutral-400 mt-1">
                      Generated: {new Date(unit.created_at).toLocaleString()}
                    </p>
                    {unit.stocked_in_at && (
                      <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                        In: {new Date(unit.stocked_in_at).toLocaleString()}
                      </p>
                    )}
                    {unit.stocked_out_at && (
                      <p className="text-[11px] text-rose-600 font-medium mt-0.5">
                        Out: {new Date(unit.stocked_out_at).toLocaleString()}
                      </p>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                      unit.status === 'in_stock'
                        ? 'bg-[#10B981] text-white'
                        : unit.status === 'generated'
                          ? 'bg-[#F59E0B] text-black'
                          : 'bg-[#EF4444] text-white'
                    }`}
                  >
                    {unit.status === 'stocked_out' && <Lock className="h-2.5 w-2.5" />}
                    {unit.status === 'in_stock'
                      ? 'IN STOCK'
                      : unit.status === 'generated'
                        ? 'GENERATED'
                        : 'STOCKED OUT'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#E5E5E5] bg-white flex items-center justify-between gap-3">
          <Link
            href={`/barcodes?productId=${encodeURIComponent(product.id)}`}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-extrabold uppercase tracking-[0.1em] rounded-md transition"
          >
            <QrCode className="h-3.5 w-3.5" />
            PRINT UNIQUE QRS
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
