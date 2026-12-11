import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/types/database';

export async function getSessionProfile(): Promise<Profile | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    return null;
  }

  return profile as Profile;
}

export async function requireAuth(): Promise<Profile> {
  const profile = await getSessionProfile();

  if (!profile) {
    redirect('/login');
  }

  if (!profile.is_active) {
    redirect('/login?error=inactive');
  }

  return profile;
}

export async function requireAdmin(): Promise<Profile> {
  const profile = await requireAuth();

  if (profile.role !== 'admin') {
    redirect('/unauthorized');
  }

  return profile;
}

export async function requireApiAuth(): Promise<
  { profile: Profile; errorResponse?: never } | { profile?: never; errorResponse: NextResponse }
> {
  const profile = await getSessionProfile();

  if (!profile) {
    return {
      errorResponse: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  if (!profile.is_active) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Your account has been deactivated. Contact an administrator.' },
        { status: 403 }
      ),
    };
  }

  return { profile };
}

export async function requireApiAdmin(): Promise<
  { profile: Profile; errorResponse?: never } | { profile?: never; errorResponse: NextResponse }
> {
  const authResult = await requireApiAuth();
  if (authResult.errorResponse) {
    return authResult;
  }

  if (authResult.profile.role !== 'admin') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Administrator role required' },
        { status: 403 }
      ),
    };
  }

  return { profile: authResult.profile };
}
