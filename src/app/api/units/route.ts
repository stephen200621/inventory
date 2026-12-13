import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const productId = request.nextUrl.searchParams.get('productId')?.trim();
  if (!productId) {
    return NextResponse.json({ error: 'productId query parameter is required' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('inventory_units')
    .select(
      '*, stocked_in_profile:profiles!inventory_units_stocked_in_by_fkey(id, full_name, email), stocked_out_profile:profiles!inventory_units_stocked_out_by_fkey(id, full_name, email)'
    )
    .eq('product_id', productId)
    .order('stocked_in_at', { ascending: false })
    .limit(200);

  if (error) {
    // Fallback without FK hint if PostgREST relationship name differs
    const fallback = await supabase
      .from('inventory_units')
      .select('*')
      .eq('product_id', productId)
      .order('stocked_in_at', { ascending: false })
      .limit(200);

    if (fallback.error) {
      return NextResponse.json({ error: fallback.error.message }, { status: 400 });
    }
    return NextResponse.json({ units: fallback.data || [] });
  }

  return NextResponse.json({ units: data || [] });
}
