import { createAdminClient } from '@/lib/supabase/server';

const BUCKET_NAME = 'product-images';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function sanitizeFileStem(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'product'
  );
}

export async function uploadBufferToProductImages(
  buffer: Uint8Array,
  contentType: string,
  stem = 'product'
): Promise<string> {
  const normalizedMime = contentType.split(';')[0].trim().toLowerCase();
  const ext = MIME_TO_EXT[normalizedMime];

  if (!ext) {
    throw new Error('Unsupported image format. Please upload JPEG, PNG, WebP, or GIF.');
  }

  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('Image exceeds the 5MB upload limit.');
  }

  const admin = createAdminClient();

  // Ensure product-images bucket exists (idempotent)
  const { data: existingBucket } = await admin.storage.getBucket(BUCKET_NAME);
  if (!existingBucket) {
    await admin.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: MAX_IMAGE_BYTES,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    });
  }

  const filePath = `${sanitizeFileStem(stem)}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error } = await admin.storage.from(BUCKET_NAME).upload(filePath, buffer, {
    contentType: normalizedMime,
    upsert: false,
  });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  const { data } = admin.storage.from(BUCKET_NAME).getPublicUrl(filePath);
  return data.publicUrl;
}

export async function importExternalImageToStorage(
  externalUrl: string,
  stem = 'product'
): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(externalUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  // If already stored in our Supabase Storage bucket, keep as-is
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl && externalUrl.startsWith(supabaseUrl)) {
    return externalUrl;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'StockPulse-Inventory/1.0',
      },
    });

    if (!res.ok) {
      return null;
    }

    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const normalizedMime = contentType.split(';')[0].trim().toLowerCase();
    if (!MIME_TO_EXT[normalizedMime]) {
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      return null;
    }

    return await uploadBufferToProductImages(new Uint8Array(arrayBuffer), normalizedMime, stem);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
