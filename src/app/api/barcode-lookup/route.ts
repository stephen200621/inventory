import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import type { BarcodeLookupResult } from '@/types/database';

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

async function lookupOpenFoodFacts(code: string): Promise<{
  result: BarcodeLookupResult | null;
  rateLimited: boolean;
}> {
  try {
    const res = await fetchWithTimeout(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
      {
        headers: {
          'User-Agent': 'StockPulseInventory/1.0 (https://vercel.com)',
        },
      }
    );

    if (res.status === 429) {
      return { result: null, rateLimited: true };
    }
    if (!res.ok) {
      return { result: null, rateLimited: false };
    }

    const data = (await res.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        product_name_en?: string;
        generic_name?: string;
        brands?: string;
        categories?: string;
        categories_tags?: string[];
        image_front_url?: string;
        image_url?: string;
      };
    };

    if (data.status !== 1 || !data.product) {
      return { result: null, rateLimited: false };
    }

    const p = data.product;
    const name = (p.product_name_en || p.product_name || '').trim();
    if (!name) {
      return { result: null, rateLimited: false };
    }

    const firstCategory = p.categories
      ? p.categories.split(',')[0].trim()
      : p.categories_tags?.[0]?.replace(/^en:/, '').replace(/-/g, ' ') || 'General';

    const descriptionParts = [p.brands ? `Brand: ${p.brands}` : '', p.generic_name || ''].filter(
      Boolean
    );

    return {
      rateLimited: false,
      result: {
        found: true,
        source: 'openfoodfacts',
        barcode: code,
        name,
        description: descriptionParts.join(' — '),
        category: firstCategory || 'General',
        imageUrl: p.image_front_url || p.image_url || null,
        brand: p.brands,
      },
    };
  } catch {
    return { result: null, rateLimited: false };
  }
}

async function lookupUpcItemDb(code: string): Promise<{
  result: BarcodeLookupResult | null;
  rateLimited: boolean;
}> {
  const apiKey = process.env.UPCITEMDB_API_KEY?.trim();
  const endpoint = apiKey
    ? `https://api.upcitemdb.com/prod/v1/lookup?upc=${encodeURIComponent(code)}`
    : `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'StockPulseInventory/1.0',
  };

  if (apiKey) {
    headers['user_key'] = apiKey;
    headers['key_type'] = '3scale';
  }

  try {
    const res = await fetchWithTimeout(endpoint, { headers });

    if (res.status === 429) {
      return { result: null, rateLimited: true };
    }
    if (!res.ok) {
      return { result: null, rateLimited: false };
    }

    const data = (await res.json()) as {
      code?: string;
      items?: Array<{
        title?: string;
        description?: string;
        category?: string;
        brand?: string;
        images?: string[];
      }>;
    };

    const item = data.items?.[0];
    if (!item || !item.title) {
      return { result: null, rateLimited: false };
    }

    const categoryLeaf = item.category
      ? item.category.split('>').pop()?.trim() || 'General'
      : 'General';

    return {
      rateLimited: false,
      result: {
        found: true,
        source: 'upcitemdb',
        barcode: code,
        name: item.title.trim(),
        description: (item.description || '').trim(),
        category: categoryLeaf,
        imageUrl: item.images?.[0] || null,
        brand: item.brand,
      },
    };
  } catch {
    return { result: null, rateLimited: false };
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const code = request.nextUrl.searchParams.get('code')?.trim() || '';
  if (!code || code.length > 64) {
    return NextResponse.json(
      { error: 'Please provide a valid barcode via ?code=...' },
      { status: 400 }
    );
  }

  let rateLimited = false;

  const off = await lookupOpenFoodFacts(code);
  if (off.rateLimited) rateLimited = true;
  if (off.result) {
    return NextResponse.json(off.result);
  }

  const upc = await lookupUpcItemDb(code);
  if (upc.rateLimited) rateLimited = true;
  if (upc.result) {
    return NextResponse.json(upc.result);
  }

  const fallback: BarcodeLookupResult = {
    found: false,
    source: 'none',
    barcode: code,
    name: '',
    description: '',
    category: 'General',
    imageUrl: null,
    rateLimited,
    message: rateLimited
      ? 'Public barcode APIs are temporarily rate-limited. Enter product details manually.'
      : 'Barcode not found in public databases. Enter product details manually.',
  };

  return NextResponse.json(fallback);
}
