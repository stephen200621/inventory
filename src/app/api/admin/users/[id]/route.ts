import { NextRequest, NextResponse } from 'next/server';
import { requireApiAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { UserRole } from '@/types/database';

interface UpdateUserBody {
  role?: UserRole;
  isActive?: boolean;
  fullName?: string;
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  let body: UpdateUserBody;
  try {
    body = (await request.json()) as UpdateUserBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (id === auth.profile.id) {
    if (body.isActive === false) {
      return NextResponse.json(
        { error: 'You cannot deactivate your own administrator account.' },
        { status: 400 }
      );
    }
    if (body.role && body.role !== 'admin') {
      return NextResponse.json(
        { error: 'You cannot demote your own administrator account.' },
        { status: 400 }
      );
    }
  }

  const updates: Record<string, unknown> = {};
  if (body.role !== undefined) {
    if (body.role !== 'admin' && body.role !== 'staff') {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
    }
    updates.role = body.role;
  }
  if (body.isActive !== undefined) {
    updates.is_active = Boolean(body.isActive);
  }
  if (body.fullName !== undefined) {
    const fullName = body.fullName.trim();
    if (!fullName) {
      return NextResponse.json({ error: 'Full name cannot be empty' }, { status: 400 });
    }
    updates.full_name = fullName;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ user: data });
}
