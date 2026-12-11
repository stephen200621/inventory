import { NextRequest, NextResponse } from 'next/server';
import { requireApiAdmin } from '@/lib/auth';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import type { UserRole } from '@/types/database';

interface CreateUserBody {
  email?: string;
  password?: string;
  fullName?: string;
  role?: UserRole;
}

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ users: data });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  let body: CreateUserBody;
  try {
    body = (await request.json()) as CreateUserBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const email = body.email?.trim().toLowerCase();
  const password = body.password || '';
  const fullName = body.fullName?.trim() || '';
  const role: UserRole = body.role === 'admin' ? 'admin' : 'staff';

  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json(
      { error: 'Password must be at least 6 characters' },
      { status: 400 }
    );
  }
  if (!fullName) {
    return NextResponse.json({ error: 'Full name is required' }, { status: 400 });
  }

  try {
    const adminClient = createAdminClient();
    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message || 'Failed to create user account' },
        { status: 400 }
      );
    }

    const { data: profile, error: profileErr } = await adminClient
      .from('profiles')
      .upsert(
        {
          id: created.user.id,
          email,
          full_name: fullName,
          role,
          is_active: true,
        },
        { onConflict: 'id' }
      )
      .select()
      .single();

    if (profileErr) {
      return NextResponse.json({ error: profileErr.message }, { status: 400 });
    }

    return NextResponse.json({ user: profile }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create user';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
