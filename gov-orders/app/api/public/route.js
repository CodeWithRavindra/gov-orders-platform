import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export function GET(req) {
  const sp = req.nextUrl.searchParams;
  const st = sp.get('state');
  const q = (sp.get('q') || '').toLowerCase();

  const list = db
    .get()
    .orders.filter((o) => o.status === 'published' && (!st || o.states.includes(st)))
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))
    .map((o) => ({
      id: o.id,
      number: o.number,
      description: o.description || '',
      department: o.department,
      category: o.category,
      issueDate: o.issueDate || '',
      effectiveDate: o.effectiveDate || '',
      sourceLanguage: o.sourceLanguage || 'en',
      states: o.states,
      publishedAt: o.publishedAt,
      file: o.file
        ? {
            originalName: o.file.originalName,
            ext: o.file.ext,
            size: o.file.size,
            pageCount: o.file.pageCount,
          }
        : null,
      versions: {
        en: { title: o.title, text: o.content },
        ...Object.fromEntries(
          Object.entries(o.translations || {})
            .filter(([, t]) => t.status === 'approved')
            .map(([k, t]) => [k, { title: t.title, text: t.text }])
        ),
      },
    }))
    .filter(
      (o) =>
        !q ||
        o.number.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q) ||
        Object.values(o.versions).some((v) => (v.title + v.text).toLowerCase().includes(q))
    );

  return N.json(list);
}
