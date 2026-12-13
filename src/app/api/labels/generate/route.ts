import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/server';
import { generateUniqueUnitCode } from '@/lib/barcode';
import type { BarcodeFormat } from '@/types/database';

interface GenerateLabelsBody {
  productId?: string;
  barcodeFormat?: BarcodeFormat;
  quantity?: number;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  let body: GenerateLabelsBody;
  try {
    body = (await request.json()) as GenerateLabelsBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const productId = body.productId?.trim();
  const barcodeFormat = body.barcodeFormat === 'CODE128' ? 'CODE128' : 'QRCODE';
  const quantity = Number(body.quantity);

  if (!productId) {
    return NextResponse.json({ error: 'productId is required' }, { status: 400 });
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200) {
    return NextResponse.json(
      { error: 'quantity must be an integer between 1 and 200' },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: product, error: productErr } = await admin
    .from('products')
    .select('id, sku, name')
    .eq('id', productId)
    .single();

  if (productErr || !product) {
    return NextResponse.json({ error: 'Product not found' }, { status: 404 });
  }

  const stem = product.sku || product.name || 'ITEM';
  const generatedCodes = new Set<string>();
  let guard = 0;

  while (generatedCodes.size < quantity && guard < quantity * 20) {
    guard++;
    generatedCodes.add(generateUniqueUnitCode(stem));
  }

  const rows = Array.from(generatedCodes).map((unitCode) => ({
    product_id: product.id,
    unit_code: unitCode,
    status: 'generated' as const,
  }));

  const { data: units, error: insertErr } = await admin
    .from('inventory_units')
    .insert(rows)
    .select('*');

  if (insertErr || !units) {
    return NextResponse.json(
      { error: insertErr?.message || 'Failed to generate unique labels' },
      { status: 400 }
    );
  }

  await admin.from('barcode_logs').insert({
    product_id: product.id,
    generated_by: auth.profile.id,
    barcode_format: barcodeFormat,
    quantity_printed: quantity,
  });

  return NextResponse.json(
    {
      units,
      unitCodes: units.map((u) => u.unit_code),
    },
    { status: 201 }
  );
}
