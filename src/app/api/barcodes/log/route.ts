import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { BarcodeFormat } from '@/types/database';

interface LogBody {
  productId?: string;
  barcodeFormat?: BarcodeFormat;
  quantityPrinted?: number;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  let body: LogBody;
  try {
    body = (await request.json()) as LogBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const productId = body.productId?.trim();
  const barcodeFormat = body.barcodeFormat;
  const quantityPrinted = Number(body.quantityPrinted);

  if (!productId) {
    return NextResponse.json({ error: 'productId is required' }, { status: 400 });
  }

  if (barcodeFormat !== 'QRCODE' && barcodeFormat !== 'CODE128' && barcodeFormat !== 'EAN13') {
    return NextResponse.json({ error: 'Invalid barcode format' }, { status: 400 });
  }

  if (!Number.isInteger(quantityPrinted) || quantityPrinted < 1 || quantityPrinted > 500) {
    return NextResponse.json(
      { error: 'quantityPrinted must be an integer between 1 and 500' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('barcode_logs')
    .insert({
      product_id: productId,
      generated_by: auth.profile.id,
      barcode_format: barcodeFormat,
      quantity_printed: quantityPrinted,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ log: data }, { status: 201 });
}
