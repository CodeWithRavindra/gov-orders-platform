import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { readOriginalFile, sanitizeFilename } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export function GET(req, { params }) {
  const order = db.get().orders.find((o) => o.id === params.id && o.status === 'published');
  if (!order || !order.file?.storedName) {
    return N.json({ error: 'Published document file not found.' }, { status: 404 });
  }

  const buf = readOriginalFile(order.file.storedName);
  if (!buf) {
    return N.json({ error: 'Document file unavailable.' }, { status: 404 });
  }

  const disposition = req.nextUrl.searchParams.get('disposition') === 'inline' ? 'inline' : 'attachment';
  const safeName = sanitizeFilename(order.file.originalName);

  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': order.file.mimeType || 'application/octet-stream',
      'Content-Disposition': `${disposition}; filename="${safeName}"`,
      'Content-Length': String(buf.length),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=60',
    },
  });
}
