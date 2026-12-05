import { getServerOrder, getServerSession } from '@/lib/serverApi';
import { canAccessOrder } from '@/lib/rbac';
import { AccessDenied } from '@/components/layout/AccessDenied';
import { DocumentPreviewClient } from '@/components/dashboard/DocumentPreviewClient';

export const dynamic = 'force-dynamic';

export default async function DocumentPreviewPage({ params }) {
  const [user, { status, order }] = await Promise.all([
    getServerSession(),
    getServerOrder(params.id),
  ]);

  if (status === 404) {
    return (
      <AccessDenied
        title="404 — Document Not Found"
        message="The requested government order document does not exist."
        backHref="/dashboard"
        backLabel="Return to workspace"
      />
    );
  }

  if (status === 403 || status === 401 || !order || !canAccessOrder(user, order)) {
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
