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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-500">
            CATALOG &amp; PRICING CONTROL
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight uppercase text-[#0A0A0A] mt-1">
            PRODUCT MANAGEMENT
          </h1>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-extrabold uppercase tracking-[0.1em] transition"
        >
          <Plus className="h-4 w-4" />
          ADD PRODUCT
        </button>
      </div>

      <div className="bg-white rounded-md border border-[#E5E5E5] p-3.5">
        <div className="relative">
          <Search className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter products by title, SKU, barcode, or category..."
            className="w-full pl-10 pr-4 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-xs font-semibold focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
          />
        </div>
      </div>

      <div className="bg-white rounded-md border border-[#E5E5E5] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F6F6] border-b border-[#E5E5E5] text-[10px] font-extrabold uppercase tracking-[0.12em] text-neutral-500">
                <th className="py-3.5 px-4">Product</th>
                <th className="py-3.5 px-4">SKU / Barcode</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4 text-right">Price (₹)</th>
                <th className="py-3.5 px-4 text-right">Stock</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs font-semibold uppercase tracking-wider text-neutral-400">
                    NO PRODUCTS FOUND
                  </td>
                </tr>
              ) : (
                filtered.map((product) => (
                  <tr key={product.id} className="hover:bg-[#F6F6F6]/60">
                    <td className="py-3.5 px-4">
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
                        <div className="min-w-0">
                          <p className="font-extrabold uppercase tracking-tight text-xs text-[#0A0A0A] truncate max-w-xs">
                            {product.name}
                          </p>
                          <p className="text-[11px] text-neutral-500 truncate max-w-xs">
                            {product.description || '—'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs">
                      <div className="font-bold text-[#0A0A0A]">{product.sku || '—'}</div>
                      <div className="text-[11px] text-neutral-500">{product.barcode}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-sm bg-[#F6F6F6] border border-[#E5E5E5] text-[#0A0A0A] text-[10px] font-bold uppercase">
                        {product.category || 'General'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-extrabold tabular-nums">
                      {formatInr(product.price)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-extrabold tabular-nums">
                      <span
                        className={
                          product.stock_quantity === 0
                            ? 'text-[#EF4444]'
                            : product.stock_quantity <= product.reorder_level
                              ? 'text-[#F59E0B]'
                              : 'text-[#10B981]'
                        }
                      >
                        {product.stock_quantity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(product)}
                          className="p-2 rounded-sm border border-[#E5E5E5] text-[#0A0A0A] hover:border-[#0A0A0A]"
                          title="Edit product"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(product)}
                          disabled={deletingId === product.id}
                          className="p-2 rounded-sm border border-rose-200 text-[#EF4444] hover:bg-rose-50 disabled:opacity-50"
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#E5E5E5] w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-[#E5E5E5] flex items-center justify-between sticky top-0 bg-white z-10">
              <h2 className="font-extrabold uppercase tracking-tight text-base text-[#0A0A0A]">
                {form.id ? 'EDIT PRODUCT' : 'NEW PRODUCT DROP'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-sm border border-[#E5E5E5] text-neutral-500 hover:text-[#0A0A0A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {errorMsg && (
                <div className="rounded-sm bg-red-50 border border-[#EF4444] px-3.5 py-2.5 text-xs font-semibold text-red-900">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-4">
                {form.imageUrl ? (
                  <img
                    src={form.imageUrl}
                    alt="Preview"
                    className="h-16 w-16 rounded-sm object-cover border border-[#E5E5E5] shrink-0"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-sm bg-[#F6F6F6] border border-[#E5E5E5] flex items-center justify-center text-neutral-400 shrink-0">
                    <Package className="h-7 w-7" />
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-[#E5E5E5] bg-[#F6F6F6] hover:border-[#0A0A0A] text-xs font-bold uppercase tracking-wider cursor-pointer">
                      {uploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {uploading ? 'UPLOADING...' : 'UPLOAD PHOTO'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                    {form.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, imageUrl: null }))}
                        className="text-xs font-bold uppercase text-[#EF4444] hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-400">
                    Uploaded to Supabase Storage bucket <code className="font-mono">product-images</code>
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Master Barcode *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={form.barcode}
                    onChange={(e) => setForm((prev) => ({ ...prev, barcode: e.target.value }))}
                    className="flex-1 px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, barcode: generateInternalCode128() }))
                    }
                    className="px-2.5 py-2 rounded-md border border-[#E5E5E5] hover:border-[#0A0A0A]"
                    title="Generate internal Code 128"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoFillFromBarcode}
                    disabled={lookingUp || !form.barcode.trim()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-50 text-white text-[11px] font-extrabold uppercase tracking-wider"
                  >
                    {lookingUp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    AUTO-FILL
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                    SKU *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, sku: e.target.value.toUpperCase() }))
                    }
                    className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                    Unit Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.price}
                    onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                    className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                    Stock Qty
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.stockQuantity}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, stockQuantity: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                    Reorder At
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.reorderLevel}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, reorderLevel: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5E5E5] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-[#E5E5E5] text-xs font-bold uppercase tracking-wider text-[#0A0A0A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-5 py-2 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-extrabold uppercase tracking-[0.1em] inline-flex items-center gap-2"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.id ? 'SAVE CHANGES' : 'CREATE PRODUCT'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
