import { NextRequest, NextResponse } from 'next/server';
import { requireApiAdmin } from '@/lib/auth';
import { uploadBufferToProductImages } from '@/lib/storage';

export async function POST(request: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid multipart form data' }, { status: 400 });
  }

  const file = formData.get('file');
  const stem = String(formData.get('stem') || 'product');

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Image file is required' }, { status: 400 });
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const publicUrl = await uploadBufferToProductImages(
      new Uint8Array(arrayBuffer),
      file.type || 'image/jpeg',
      stem
    );
    return NextResponse.json({ publicUrl }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upload failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
