import { getServerSession } from '@/lib/serverApi';
import { PERMISSIONS, hasPermission } from '@/lib/rbac';
import { AccessDenied } from '@/components/layout/AccessDenied';
import { NewOrderClient } from '@/components/dashboard/NewOrderClient';

export const dynamic = 'force-dynamic';

export default async function NewOrderPage() {
  const user = await getServerSession();
  if (!user || !hasPermission(user, PERMISSIONS.ORDERS_CREATE)) {
    return (
      <AccessDenied
        title="403 — Upload Permission Required"
        message="Only Government Officials and Super Administrators can upload new government orders."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  return <NewOrderClient initialUser={user} />;
}
