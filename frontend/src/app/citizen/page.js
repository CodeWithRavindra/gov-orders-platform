import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/serverApi';
import { ROLES } from '@/lib/rbac';
import { CitizenDashboardClient } from '@/components/portal/CitizenDashboardClient';
export const dynamic = 'force-dynamic';
export default async function CitizenDashboardPage() {
  const user = await getServerSession();
  if (!user) {
    redirect('/login?next=/citizen');
  }
  if (user.role !== ROLES.CITIZEN) {
    redirect('/dashboard');
  }
  return <CitizenDashboardClient initialUser={user} />;
}
