import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { ROLES } from '@/lib/rbac';
import { AccessDenied } from '@/components/layout/AccessDenied';
import { PublicLayout } from '@/components/portal/PublicLayout';

export const dynamic = 'force-dynamic';

export default function DashboardLayout({ children }) {
  const user = currentUser();
  if (!user) {
    redirect('/login');
  }

  if (user.role === ROLES.CITIZEN) {
    return (
      <PublicLayout>
        <AccessDenied
          title="403 — Citizen Portal Only"
          message="Citizen accounts can only access published public government orders and state gazettes."
          backHref="/"
          backLabel="Go to Public Gazette Portal"
        />
      </PublicLayout>
    );
  }

  return children;
}
