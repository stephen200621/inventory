import { NextRequest, NextResponse } from 'next/server';
import { requireApiAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { importExternalImageToStorage } from '@/lib/storage';

interface UpdateProductBody {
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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  let body: UpdateProductBody;
  try {
    body = (await request.json()) as UpdateProductBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (body.barcode !== undefined) {
    const barcode = body.barcode.trim();
    if (!barcode) return NextResponse.json({ error: 'Barcode cannot be empty' }, { status: 400 });
    updates.barcode = barcode;
  }
  if (body.sku !== undefined) {
    const sku = body.sku.trim().toUpperCase();
    if (!sku) return NextResponse.json({ error: 'SKU cannot be empty' }, { status: 400 });
    updates.sku = sku;
  }
  if (body.name !== undefined) {
    const name = body.name.trim();
    if (!name) return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 });
    updates.name = name;
  }
  if (body.description !== undefined) {
    updates.description = body.description.trim();
  }
  if (body.category !== undefined) {
    updates.category = body.category.trim() || 'General';
  }
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: 'Price must be 0 or greater' }, { status: 400 });
    }
    updates.price = price;
  }
  if (body.reorderLevel !== undefined) {
    const reorderLevel = Number(body.reorderLevel);
    if (!Number.isInteger(reorderLevel) || reorderLevel < 0) {
      return NextResponse.json(
        { error: 'Reorder level must be a non-negative integer' },
        { status: 400 }
      );
    }
    updates.reorder_level = reorderLevel;
  }
  if (body.stockQuantity !== undefined) {
    const stockQuantity = Number(body.stockQuantity);
    if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
      return NextResponse.json(
        { error: 'Stock quantity must be a non-negative integer' },
        { status: 400 }
      );
    }
    updates.stock_quantity = stockQuantity;
  }

  if (body.imageUrl !== undefined) {
    updates.image_url = body.imageUrl ? body.imageUrl.trim() : null;
  } else if (body.externalImageUrl?.trim()) {
    const uploaded = await importExternalImageToStorage(
      body.externalImageUrl.trim(),
      String(updates.sku || id)
    );
    updates.image_url = uploaded || body.externalImageUrl.trim();
  }

  const supabase = await createClient();
  const { data: product, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    const status = error.code === '23505' ? 409 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  return NextResponse.json({ product });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const supabase = await createClient();

  const { error } = await supabase.from('products').delete().eq('id', id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ deleted: true });
}
