import { NextRequest, NextResponse } from 'next/server';
import { requireApiAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { importExternalImageToStorage } from '@/lib/storage';
import { generateInternalSku } from '@/lib/barcode';

interface CreateProductBody {
  barcode?: string;
  sku?: string;
  name?: string;
  description?: string;
  category?: string;
  price?: number;
  imageUrl?: string | null;
  externalImageUrl?: string | null;
  stockQuantity?: number;
  reorderLevel?: number;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  let body: CreateProductBody;
  try {
    body = (await request.json()) as CreateProductBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const barcode = body.barcode?.trim();
  const sku = (body.sku?.trim() || generateInternalSku()).toUpperCase();
  const name = body.name?.trim();
  const description = (body.description || '').trim();
  const category = (body.category || 'General').trim() || 'General';
  const price = Number(body.price ?? 0);
  const stockQuantity = Number(body.stockQuantity ?? 0);
  const reorderLevel = Number(body.reorderLevel ?? 5);

  if (!barcode) {
    return NextResponse.json({ error: 'Barcode is required' }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: 'Product name is required' }, { status: 400 });
  }
  if (!Number.isFinite(price) || price < 0) {
    return NextResponse.json({ error: 'Price must be 0 or greater' }, { status: 400 });
  }
  if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
    return NextResponse.json(
      { error: 'Stock quantity must be a non-negative integer' },
      { status: 400 }
    );
  }
  if (!Number.isInteger(reorderLevel) || reorderLevel < 0) {
    return NextResponse.json(
      { error: 'Reorder level must be a non-negative integer' },
      { status: 400 }
    );
  }

  let finalImageUrl = body.imageUrl?.trim() || null;

  if (!finalImageUrl && body.externalImageUrl?.trim()) {
    const uploadedUrl = await importExternalImageToStorage(body.externalImageUrl.trim(), sku);
    finalImageUrl = uploadedUrl || body.externalImageUrl.trim();
  }

  const supabase = await createClient();
  const { data: inserted, error } = await supabase
    .from('products')
    .insert({
      barcode,
      sku,
      name,
      description,
      category,
      price,
      image_url: finalImageUrl,
      stock_quantity: 0,
      reorder_level: reorderLevel,
      created_by: auth.profile.id,
    })
    .select()
    .single();

  if (error || !inserted) {
    const status = error?.code === '23505' ? 409 : 400;
    return NextResponse.json({ error: error?.message || 'Failed to create product' }, { status });
  }

  let product = inserted;
  if (stockQuantity > 0) {
    const { error: stockErr } = await supabase.rpc('adjust_inventory_stock', {
      p_barcode: barcode,
      p_change: stockQuantity,
      p_type: 'stock_in',
      p_note: 'Initial product stock',
    });

    if (!stockErr) {
      const { data: refreshed } = await supabase
        .from('products')
        .select('*')
        .eq('id', inserted.id)
        .single();
      if (refreshed) {
        product = refreshed;
      }
    }
  }

  return NextResponse.json({ product }, { status: 201 });
}
