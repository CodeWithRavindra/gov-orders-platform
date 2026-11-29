import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { canAccessOrder } from '@/lib/rbac';
import { AccessDenied } from '@/components/layout/AccessDenied';
import { ReviewOrderClient } from '@/components/dashboard/ReviewOrderClient';

export const dynamic = 'force-dynamic';

export default function ReviewOrderPage({ params }) {
  const user = currentUser();
  const order = db.get().orders.find((o) => o.id === params.id);

  if (!order) {
    return (
      <AccessDenied
        title="404 — Order Not Found"
        message="The requested government order does not exist."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  if (!canAccessOrder(user, order)) {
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
