import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { ROLES } from '@/lib/rbac';
import { CitizenDashboardClient } from '@/components/portal/CitizenDashboardClient';

export const dynamic = 'force-dynamic';

export default function CitizenDashboardPage() {
  const user = currentUser();
  if (!user) {
    redirect('/login?next=/citizen');
  }
  if (user.role !== ROLES.CITIZEN) {
    redirect('/dashboard');
  }

  return <CitizenDashboardClient initialUser={user} />;
}
