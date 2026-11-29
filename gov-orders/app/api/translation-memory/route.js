import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { ROLES } from '@/lib/rbac';
import { findExactTmMatch, findSimilarTmSuggestions } from '@/lib/translationQuality';

export const dynamic = 'force-dynamic';

export function GET(req) {
  const u = requireAuth();
  if (!u || u.role === ROLES.CITIZEN) {
    return N.json({ error: 'Forbidden' }, { status: u ? 403 : 401 });
  }

  const sp = req.nextUrl.searchParams;
  const q = sp.get('q');
  const src = sp.get('source') || 'en';
  const tgt = sp.get('target');
  const list = db.get().translationMemory || [];

  if (q && tgt) {
    const exact = findExactTmMatch(list, q, src, tgt);
    const suggestions = findSimilarTmSuggestions(list, q, src, tgt, 5);
    return N.json({ exact, suggestions });
  }

  return N.json({
    total: list.length,
    entries: list.slice(-50).reverse(),
  });
}
