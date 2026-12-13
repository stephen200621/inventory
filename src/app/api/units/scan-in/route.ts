import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { ScanUnitResult } from '@/types/database';

interface ScanInBody {
  unitCode?: string;
  productId?: string;
  note?: string;
}

function extractSkuCandidate(unitCode: string): string | null {
  const trimmed = unitCode.trim();
  if (trimmed.includes('::')) {
    const skuPart = trimmed.split('::')[0]?.trim();
    return skuPart || null;
  }
  const dashIdx = trimmed.lastIndexOf('-');
  if (dashIdx > 0) {
    const prefix = trimmed.slice(0, dashIdx).trim();
    return prefix || null;
  }
  return null;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  let body: ScanInBody;
  try {
    body = (await request.json()) as ScanInBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const unitCode = body.unitCode?.trim();
  const note = (body.note || '').trim();
  let productId = body.productId?.trim() || '';

  if (!unitCode) {
    return NextResponse.json({ error: 'Unit QR / barcode is required' }, { status: 400 });
  }

  const supabase = await createClient();

  // Auto-identify product if formatted as SKU::UNIQUE_ID or <PRODUCT_SKU>-<6CHAR>
  if (!productId) {
    const skuCandidate = extractSkuCandidate(unitCode);
    if (skuCandidate) {
      const { data: matchedProduct } = await supabase
        .from('products')
        .select('id')
        .ilike('sku', skuCandidate)
        .maybeSingle();

      if (matchedProduct?.id) {
        productId = matchedProduct.id;
      }
    }
  }

  if (!productId) {
    return NextResponse.json(
      {
        error:
          'Select a product for Stock-In (or scan a pre-formatted SKU::UNIQUE_ID / SKU-XXXXXX unit code).',
      },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('scan_unit_stock_in', {
    p_unit_code: unitCode,
    p_product_id: productId,
    p_note: note,
  });

  if (error) {
    const msg = error.message || 'Stock-In failed';
    const isDuplicate = msg.includes('DUPLICATE_STOCK_IN');
    const isUnauthorized =
      msg.toLowerCase().includes('unauthorized') || msg.toLowerCase().includes('inactive');
    const status = isDuplicate ? 409 : isUnauthorized ? 403 : 400;
    return NextResponse.json({ error: msg, code: isDuplicate ? 'DUPLICATE_STOCK_IN' : 'ERROR' }, { status });
  }

  const row = (Array.isArray(data) ? data[0] : data) as ScanUnitResult | null;
  if (!row) {
    return NextResponse.json({ error: 'No result returned from Stock-In' }, { status: 500 });
  }

  return NextResponse.json({ result: row });
}
