import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { canAccessOrder } from '@/lib/rbac';
import { AccessDenied } from '@/components/layout/AccessDenied';
import { DocumentPreviewClient } from '@/components/dashboard/DocumentPreviewClient';

export const dynamic = 'force-dynamic';

export default function DocumentPreviewPage({ params }) {
  const user = currentUser();
  const order = db.get().orders.find((o) => o.id === params.id);

  if (!order) {
    return (
      <AccessDenied
        title="404 — Document Not Found"
        message="The requested government order document does not exist."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  if (!canAccessOrder(user, order)) {
    return (
      <AccessDenied
        title="403 — Access Denied"
        message="You do not have permission to preview or download this document."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  return <DocumentPreviewClient orderId={params.id} initialUser={user} />;
}
