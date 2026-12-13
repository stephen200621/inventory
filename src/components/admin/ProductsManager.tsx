'use client';

import { useMemo, useState } from 'react';
import { generateInternalCode128, generateInternalSku } from '@/lib/barcode';
import { formatInr } from '@/lib/format';
import type { BarcodeLookupResult, Product } from '@/types/database';
import {
  Edit3,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface ProductFormState {
  id?: string;
  barcode: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  price: string;
  stockQuantity: string;
  reorderLevel: string;
  imageUrl: string | null;
}

function emptyForm(): ProductFormState {
  return {
    barcode: generateInternalCode128(),
    sku: generateInternalSku(),
    name: '',
    description: '',
    category: 'General',
    price: '0.00',
    stockQuantity: '0',
    reorderLevel: '5',
    imageUrl: null,
  };
}

export default function ProductsManager({
  initialProducts,
}: {
  initialProducts: Product[];
}) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ProductFormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  function openAddModal() {
    setForm(emptyForm());
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openEditModal(product: Product) {
    setForm({
      id: product.id,
      barcode: product.barcode,
      sku: product.sku || '',
      name: product.name,
      description: product.description || '',
      category: product.category || 'General',
      price: Number(product.price).toFixed(2),
      stockQuantity: String(product.stock_quantity),
      reorderLevel: String(product.reorder_level),
      imageUrl: product.image_url,
    });
    setErrorMsg(null);
    setModalOpen(true);
  }

  async function handleAutoFillFromBarcode() {
    const code = form.barcode.trim();
    if (!code) return;
    setLookingUp(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/barcode-lookup?code=${encodeURIComponent(code)}`);
      const data = (await res.json()) as BarcodeLookupResult;
      if (data.found) {
        setForm((prev) => ({
          ...prev,
          name: data.name || prev.name,
          description: data.description || prev.description,
          category: data.category || prev.category,
          imageUrl: data.imageUrl || prev.imageUrl,
        }));
      } else {
        setErrorMsg(data.message || 'No public match found for that barcode.');
      }
    } finally {
      setLookingUp(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('stem', form.sku || form.barcode || 'product');
      const res = await fetch('/api/admin/upload', { method: 'POST', body: fd });
      const data = (await res.json()) as { publicUrl?: string; error?: string };
      if (!res.ok || !data.publicUrl) {
        setErrorMsg(data.error || 'Image upload failed');
        return;
      }
      setForm((prev) => ({ ...prev, imageUrl: data.publicUrl || null }));
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);

    try {
      const isEdit = Boolean(form.id);
      const endpoint = isEdit ? `/api/admin/products/${form.id}` : '/api/admin/products';
      const method = isEdit ? 'PATCH' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barcode: form.barcode.trim(),
          sku: form.sku.trim(),
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category.trim() || 'General',
          price: Number(form.price || 0),
          stockQuantity: Number(form.stockQuantity || 0),
          reorderLevel: Number(form.reorderLevel || 5),
          externalImageUrl: form.imageUrl,
        }),
      });

      const data = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !data.product) {
        setErrorMsg(data.error || 'Failed to save product');
        return;
      }

      if (isEdit) {
        setProducts((prev) =>
          prev.map((p) => (p.id === data.product!.id ? data.product! : p))
        );
      } else {
        setProducts((prev) => [data.product!, ...prev]);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(product: Product) {
    if (!window.confirm(`Delete "${product.name}" (${product.sku || product.barcode})?`)) {
      return;
    }
    setDeletingId(product.id);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setProducts((prev) => prev.filter((p) => p.id !== product.id));
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#D8CFC2]/70 pb-5">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#B45309]">
            Catalog &amp; Pricing Control
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mt-1">
            Product Management
          </h1>
        </div>

        <button suppressHydrationWarning
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] shadow-[0_6px_18px_rgba(24,24,27,0.16)] transition-all hover:-translate-y-0.5 text-xs font-semibold uppercase tracking-[0.12em]"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-3.5">
        <div className="relative">
          <Search className="h-4 w-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input suppressHydrationWarning
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter products by title, SKU, barcode, or category..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/85 text-xs font-medium text-[#1C1917] placeholder:text-[#78716C]/70 focus:outline-none focus:border-[#18181B]"
          />
        </div>
      </div>

      <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F3EFE9]/80 border-b border-[#D8CFC2]/70 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
                <th className="py-3.5 px-4">Product</th>
                <th className="py-3.5 px-4">SKU / Barcode</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4 text-right">Price (₹)</th>
                <th className="py-3.5 px-4 text-right">Stock</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D8CFC2]/45 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-xs font-semibold uppercase tracking-wider text-[#78716C]"
                  >
                    No products found
                  </td>
                </tr>
              ) : (
                filtered.map((product) => (
                  <tr key={product.id} className="hover:bg-[#F3EFE9]/50 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                            className="h-10 w-10 rounded-lg object-cover border border-[#D8CFC2]/75 bg-[#F3EFE9] shrink-0"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-lg bg-[#F3EFE9] border border-[#D8CFC2]/75 flex items-center justify-center text-[#78716C]/60 shrink-0">
                            <Package className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-xs text-[#1C1917] truncate max-w-xs">
                            {product.name}
                          </p>
                          <p className="text-[11px] text-[#78716C] truncate max-w-xs">
                            {product.description || '—'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs">
                      <div className="font-semibold text-[#1C1917]">{product.sku || '—'}</div>
                      <div className="text-[11px] text-[#78716C]">{product.barcode}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F3EFE9] border border-[#D8CFC2]/75 text-[#78716C] text-[10px] font-semibold uppercase">
                        {product.category || 'General'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-[#1C1917]">
                      {formatInr(product.price)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums">
                      <span
                        className={
                          product.stock_quantity === 0
                            ? 'inline-flex px-2 py-0.5 rounded-full text-xs bg-[#FDE8E8] text-[#B91C1C]'
                            : product.stock_quantity <= product.reorder_level
                              ? 'inline-flex px-2 py-0.5 rounded-full text-xs bg-[#FCEFD9] text-[#B45309]'
                              : 'inline-flex px-2 py-0.5 rounded-full text-xs bg-[#E6F2EC] text-[#2F6B4F]'
                        }
                      >
                        {product.stock_quantity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button suppressHydrationWarning
                          type="button"
                          onClick={() => openEditModal(product)}
                          className="p-2 rounded-lg border border-[#D8CFC2]/80 bg-[#FFFDF9]/85 text-[#1C1917] hover:border-[#18181B] transition-colors"
                          title="Edit product"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button suppressHydrationWarning
                          type="button"
                          onClick={() => void handleDelete(product)}
                          disabled={deletingId === product.id}
                          className="p-2 rounded-lg border border-[#B91C1C]/25 bg-[#FDE8E8]/80 text-[#B91C1C] hover:bg-[#FDE8E8] disabled:opacity-50 transition-colors"
                          title="Delete product"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/35 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="relative bg-[#FAF7F2]/95 backdrop-blur-xl rounded-2xl border border-[#D8CFC2]/90 shadow-[0_24px_64px_rgba(28,25,23,0.18)] w-full max-w-lg max-h-[90vh] overflow-y-auto text-[#1C1917]">
            <div className="px-6 py-4 border-b border-[#D8CFC2]/70 flex items-center justify-between sticky top-0 bg-[#FAF7F2]/95 backdrop-blur-md z-10 rounded-t-2xl">
              <h2 className="font-display font-bold tracking-tight text-lg text-[#1C1917]">
                {form.id ? 'Edit Product' : 'New Product Drop'}
              </h2>
              <button suppressHydrationWarning
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg border border-[#D8CFC2]/80 bg-[#FFFDF9] text-[#78716C] hover:text-[#1C1917] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {errorMsg && (
                <div className="rounded-xl bg-[#FDE8E8] border border-[#B91C1C]/25 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-4">
                {form.imageUrl ? (
                  <img
                    src={form.imageUrl}
                    alt="Preview"
                    className="h-16 w-16 rounded-xl object-cover border border-[#D8CFC2]/80 bg-[#F3EFE9] shrink-0"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-xl bg-[#F3EFE9] border border-[#D8CFC2]/80 flex items-center justify-center text-[#78716C]/60 shrink-0">
                    <Package className="h-7 w-7" />
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#D8CFC2]/85 bg-[#FFFDF9] hover:border-[#18181B] text-[10px] font-semibold uppercase tracking-[0.12em] text-[#1C1917] cursor-pointer transition-colors">
                      {uploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 text-[#B45309]" />
                      )}
                      {uploading ? 'Uploading...' : 'Upload Photo'}
                      <input suppressHydrationWarning
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                    {form.imageUrl && (
                      <button suppressHydrationWarning
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, imageUrl: null }))}
                        className="text-xs font-semibold uppercase text-[#B91C1C] hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#78716C]">
                    Uploaded to Supabase Storage bucket <code className="font-mono">product-images</code>
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                  Master Barcode *
                </label>
                <div className="flex gap-2">
                  <input suppressHydrationWarning
                    type="text"
                    required
                    value={form.barcode}
                    onChange={(e) => setForm((prev) => ({ ...prev, barcode: e.target.value }))}
                    className="flex-1 px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] font-mono text-sm text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                  />
                  <button suppressHydrationWarning
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, barcode: generateInternalCode128() }))
                    }
                    className="px-2.5 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-[#B45309] hover:border-[#18181B] transition-colors"
                    title="Generate internal Code 128"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button suppressHydrationWarning
                    type="button"
                    onClick={handleAutoFillFromBarcode}
                    disabled={lookingUp || !form.barcode.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] shadow-[0_6px_18px_rgba(24,24,27,0.16)] transition-all disabled:opacity-50 text-[10px] font-semibold uppercase tracking-wider"
                  >
                    {lookingUp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Auto-Fill
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                  Product Name *
                </label>
                <input suppressHydrationWarning
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm font-medium text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                    SKU *
                  </label>
                  <input suppressHydrationWarning
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, sku: e.target.value.toUpperCase() }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] font-mono text-sm text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                    Category
                  </label>
                  <input suppressHydrationWarning
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                  Description
                </label>
                <textarea suppressHydrationWarning
                  rows={2}
                  value={form.description}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                    Unit Price (₹)
                  </label>
                  <input suppressHydrationWarning
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.price}
                    onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm font-semibold tabular-nums text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                    Stock Qty
                  </label>
                  <input suppressHydrationWarning
                    type="number"
                    min="0"
                    required
                    value={form.stockQuantity}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, stockQuantity: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm font-semibold tabular-nums text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                    Reorder At
                  </label>
                  <input suppressHydrationWarning
                    type="number"
                    min="0"
                    required
                    value={form.reorderLevel}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, reorderLevel: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm font-semibold tabular-nums text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#D8CFC2]/70 flex justify-end gap-2.5">
                <button suppressHydrationWarning
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#D8CFC2]/85 bg-[#FFFDF9] text-xs font-semibold uppercase tracking-wider text-[#78716C] hover:text-[#1C1917] transition-colors"
                >
                  Cancel
                </button>
                <button suppressHydrationWarning
                  type="submit"
                  disabled={saving || uploading}
                  className="px-6 py-2 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] shadow-[0_6px_18px_rgba(24,24,27,0.16)] transition-all disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-2"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.id ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
