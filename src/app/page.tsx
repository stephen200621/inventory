import { redirect } from 'next/navigation';
import { getSessionProfile } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const profile = await getSessionProfile();

  if (!profile) {
    redirect('/login');
  }

  if (!profile.is_active) {
    redirect('/login?error=inactive');
  }

  if (profile.role === 'admin') {
    redirect('/admin');
  }

  redirect('/inventory');
}
