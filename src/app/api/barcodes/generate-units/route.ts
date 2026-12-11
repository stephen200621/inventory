import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { generateInternalEan13 } from '@/lib/barcode';
import type { BarcodeFormat } from '@/types/database';

interface GenerateUnitsBody {
  productId?: string;
  barcodeFormat?: BarcodeFormat;
  quantity?: number;
}

function buildUniqueCode128(stem: string, index: number): string {
  const cleanStem =
    stem
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, '')
      .slice(0, 12) || 'UNIT';
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '0');
  const seq = String(index + 1).padStart(2, '0');
  const ts = Date.now().toString(36).toUpperCase().slice(-4);
  return `${cleanStem}-${ts}${rand}-${seq}`;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  let body: GenerateUnitsBody;
  try {
    body = (await request.json()) as GenerateUnitsBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const productId = body.productId?.trim();
  const barcodeFormat = body.barcodeFormat;
  const quantity = Number(body.quantity);

  if (!productId) {
    return NextResponse.json({ error: 'productId is required' }, { status: 400 });
  }
  if (barcodeFormat !== 'CODE128' && barcodeFormat !== 'EAN13') {
    return NextResponse.json({ error: 'Invalid barcode format' }, { status: 400 });
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200) {
    return NextResponse.json(
      { error: 'quantity must be an integer between 1 and 200' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: product, error: productErr } = await supabase
    .from('products')
    .select('id, sku, name')
    .eq('id', productId)
    .single();

  if (productErr || !product) {
    return NextResponse.json({ error: 'Product not found' }, { status: 404 });
  }

  const generatedSet = new Set<string>();
  const stem = product.sku || product.name || 'ITEM';
  let attempts = 0;
  while (generatedSet.size < quantity && attempts < quantity * 10) {
    attempts++;
    const code =
      barcodeFormat === 'EAN13'
        ? generateInternalEan13()
        : buildUniqueCode128(stem, generatedSet.size);
    generatedSet.add(code);
  }

  const rows = Array.from(generatedSet).map((unitBarcode) => ({
    product_id: product.id,
    unit_barcode: unitBarcode,
    status: 'in_stock' as const,
    created_by: auth.profile.id,
  }));

  const { data: units, error: insertErr } = await supabase
    .from('product_units')
    .insert(rows)
    .select('*');

  if (insertErr || !units) {
    return NextResponse.json(
      { error: insertErr?.message || 'Failed to generate unique unit barcodes' },
      { status: 400 }
    );
  }

  await supabase.from('barcode_logs').insert({
    product_id: product.id,
    generated_by: auth.profile.id,
    barcode_format: barcodeFormat,
    quantity_printed: quantity,
  });

  return NextResponse.json({ units }, { status: 201 });
}
