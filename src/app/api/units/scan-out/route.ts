import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { ScanUnitResult } from '@/types/database';

interface ScanOutBody {
  unitCode?: string;
  note?: string;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  let body: ScanOutBody;
  try {
    body = (await request.json()) as ScanOutBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const unitCode = body.unitCode?.trim();
  const note = (body.note || '').trim();

  if (!unitCode) {
    return NextResponse.json({ error: 'Label QR / barcode is required' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('scan_unit_stock_out', {
    p_unit_code: unitCode,
    p_note: note,
  });

  if (error) {
    const msg = error.message || 'Stock-Out failed';
    const isDuplicate = msg.includes('DUPLICATE_STOCK_OUT');
    const isNotInStock = msg.includes('NOT_IN_STOCK');
    const isUnknown = msg.includes('UNKNOWN_LABEL');
    const isUnauthorized =
      msg.toLowerCase().includes('unauthorized') || msg.toLowerCase().includes('inactive');

    const code = isDuplicate
      ? 'DUPLICATE_STOCK_OUT'
      : isNotInStock
        ? 'NOT_IN_STOCK'
        : isUnknown
          ? 'UNKNOWN_LABEL'
          : 'ERROR';

    const status = isDuplicate
      ? 409
      : isUnknown
        ? 404
        : isUnauthorized
          ? 403
          : 400;

    return NextResponse.json({ error: msg, code }, { status });
  }

  const row = (Array.isArray(data) ? data[0] : data) as ScanUnitResult | null;
  if (!row) {
    return NextResponse.json({ error: 'No result returned from Stock-Out' }, { status: 500 });
  }

  return NextResponse.json({ result: row });
}
