import { getServerSession } from '@/lib/serverApi';
import { ROLES } from '@/lib/rbac';
import { AccessDenied } from '@/components/layout/AccessDenied';
import { AdminGovernanceClient } from '@/components/dashboard/AdminGovernanceClient';

export const dynamic = 'force-dynamic';

export default async function AdminGovernancePage() {
  const user = await getServerSession();
  if (!user || user.role !== ROLES.SUPER_ADMIN) {
    return (
      <AccessDenied
        title="403 — Super Admin Required"
        message="User management, system settings, and platform governance are restricted to SUPER_ADMIN accounts."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  return <AdminGovernanceClient initialUser={user} />;
}
