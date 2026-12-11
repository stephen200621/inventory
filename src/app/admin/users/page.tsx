import { createClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth';
import UsersManager from '@/components/admin/UsersManager';
import type { Profile } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const currentAdmin = await requireAdmin();
  const supabase = await createClient();

  const { data: users } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });

  return (
    <UsersManager
      initialUsers={(users || []) as Profile[]}
      currentUserId={currentAdmin.id}
    />
  );
}
