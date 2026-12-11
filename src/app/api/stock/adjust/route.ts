import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { TransactionType } from '@/types/database';

interface AdjustBody {
  barcode?: string;
  change?: number;
  type?: TransactionType;
  note?: string;
}

interface RpcRow {
  product_id: string;
  product_name: string;
  new_stock: number;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  let body: AdjustBody;
  try {
    body = (await request.json()) as AdjustBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const barcode = body.barcode?.trim();
  const type = body.type;
  const rawChange = Number(body.change);
  const note = (body.note || '').trim();

  if (!barcode) {
    return NextResponse.json({ error: 'Barcode is required' }, { status: 400 });
  }

  if (!type || !['stock_in', 'stock_out', 'adjustment'].includes(type)) {
    return NextResponse.json({ error: 'Invalid transaction type' }, { status: 400 });
  }

  if (type === 'adjustment' && auth.profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Only administrators can perform manual stock adjustments' },
      { status: 403 }
    );
  }

  if (!Number.isInteger(rawChange) || rawChange === 0) {
    return NextResponse.json(
      { error: 'Stock change must be a non-zero integer' },
      { status: 400 }
    );
  }

  const normalizedChange =
    type === 'stock_in'
      ? Math.abs(rawChange)
      : type === 'stock_out'
        ? -Math.abs(rawChange)
        : rawChange;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('adjust_inventory_stock', {
    p_barcode: barcode,
    p_change: normalizedChange,
    p_type: type,
    p_note: note,
  });

  if (error) {
    const msg = error.message || 'Stock adjustment failed';
    const lower = msg.toLowerCase();
    const status = lower.includes('not found')
      ? 404
      : lower.includes('unauthorized') || lower.includes('inactive') || lower.includes('only administrators')
        ? 403
        : lower.includes('insufficient') ||
            lower.includes('already been stocked out') ||
            lower.includes('already registered')
          ? 409
          : 400;
    return NextResponse.json({ error: msg }, { status });
  }

  const row = (Array.isArray(data) ? data[0] : data) as RpcRow | null;
  if (!row) {
    return NextResponse.json({ error: 'No result returned from stock update' }, { status: 500 });
  }

  return NextResponse.json({
    result: {
      product_id: row.product_id,
      product_name: row.product_name,
      new_stock: row.new_stock,
      change_amount: normalizedChange,
      type,
    },
  });
}
