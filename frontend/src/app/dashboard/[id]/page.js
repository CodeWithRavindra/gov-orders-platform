import { getServerOrder, getServerSession } from '@/lib/serverApi';
import { canAccessOrder } from '@/lib/rbac';
import { AccessDenied } from '@/components/layout/AccessDenied';
import { ReviewOrderClient } from '@/components/dashboard/ReviewOrderClient';

export const dynamic = 'force-dynamic';

export default async function ReviewOrderPage({ params }) {
  const [user, { status, order }] = await Promise.all([
    getServerSession(),
    getServerOrder(params.id),
  ]);

  if (status === 404) {
    return (
      <AccessDenied
        title="404 — Order Not Found"
        message="The requested government order does not exist."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  if (status === 403 || status === 401 || !order || !canAccessOrder(user, order)) {
    return (
      <AccessDenied
        title="403 — Access Denied"
        message="You are not authorized to access this order. Orders are scoped to owning departments and explicitly assigned reviewers."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  return <ReviewOrderClient orderId={params.id} initialUser={user} />;
}
