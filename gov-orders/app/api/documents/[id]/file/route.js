import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { canAccessOrder } from '@/lib/rbac';
import { readOriginalFile, sanitizeFilename } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export function GET(req, { params }) {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Authentication required.' }, { status: 401 });

  const order = db.get().orders.find((o) => o.id === params.id);
  if (!order) return N.json({ error: 'Document not found.' }, { status: 404 });

  if (!canAccessOrder(u, order)) {
    return N.json({ error: 'Forbidden: You are not authorized to access this document.' }, { status: 403 });
  }

  if (!order.file?.storedName) {
    return N.json({ error: 'No original uploaded file is attached to this order.' }, { status: 404 });
  }

  const buf = readOriginalFile(order.file.storedName);
  if (!buf) {
    return N.json({ error: 'Stored original file is missing from secure storage.' }, { status: 404 });
  }

  const disposition = req.nextUrl.searchParams.get('disposition') === 'inline' ? 'inline' : 'attachment';
  const safeName = sanitizeFilename(order.file.originalName);

  return new NextResponseSafe(buf, order.file.mimeType, disposition, safeName);
}

class NextResponseSafe extends Response {
  constructor(buf, mimeType, disposition, safeName) {
    super(buf, {
      status: 200,
      headers: {
        'Content-Type': mimeType || 'application/octet-stream',
        'Content-Disposition': `${disposition}; filename="${safeName}"`,
        'Content-Length': String(buf.length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  }
}
