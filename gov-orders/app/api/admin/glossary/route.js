import { NextResponse as N } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db';
import { appendAuditLog, requireAuth, requirePermission } from '@/lib/auth';
import { PERMISSIONS, ROLES } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export function GET() {
  const u = requireAuth();
  if (!u || u.role === ROLES.CITIZEN) {
    return N.json({ error: 'Forbidden' }, { status: u ? 403 : 401 });
  }
  const d = db.get();
  return N.json({ glossary: d.glossary || [] });
}

export async function POST(req) {
  const actor = requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  if (!actor) return N.json({ error: 'Forbidden: SUPER_ADMIN required.' }, { status: 403 });

  const b = await req.json();
  const sourceTerm = String(b.sourceTerm || '').trim();
  const sourceLanguage = String(b.sourceLanguage || 'en').trim() || 'en';
  const category = String(b.category || 'Official').trim() || 'Official';
  const translations = b.translations && typeof b.translations === 'object' ? b.translations : {};

  if (!sourceTerm || !Object.values(translations).some((v) => String(v || '').trim())) {
    return N.json({ error: 'Source term and at least one approved translation are required.' }, { status: 400 });
  }

  const cleanTranslations = {};
  for (const [k, v] of Object.entries(translations)) {
    if (String(v || '').trim()) cleanTranslations[k] = String(v).trim();
  }

  const d = db.get();
  if (!Array.isArray(d.glossary)) d.glossary = [];

  const term = {
    id: 'g-' + crypto.randomUUID().slice(0, 6),
    sourceTerm,
    sourceLanguage,
    category,
    translations: cleanTranslations,
    createdBy: actor.name,
    updatedAt: new Date().toISOString(),
  };

  d.glossary.unshift(term);
  appendAuditLog(d, actor, 'GLOSSARY_TERM_ADDED', sourceTerm);
  db.save(d);
  return N.json({ term }, { status: 201 });
}

export async function PATCH(req) {
  const actor = requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  if (!actor) return N.json({ error: 'Forbidden: SUPER_ADMIN required.' }, { status: 403 });

  const b = await req.json();
  const id = String(b.id || '');
  const d = db.get();
  const term = (d.glossary || []).find((x) => x.id === id);
  if (!term) return N.json({ error: 'Glossary term not found.' }, { status: 404 });

  if (b.sourceTerm?.trim()) term.sourceTerm = b.sourceTerm.trim();
  if (b.category?.trim()) term.category = b.category.trim();
  if (b.translations && typeof b.translations === 'object') {
    for (const [k, v] of Object.entries(b.translations)) {
      if (String(v || '').trim()) term.translations[k] = String(v).trim();
      else delete term.translations[k];
    }
  }
  term.updatedAt = new Date().toISOString();
  appendAuditLog(d, actor, 'GLOSSARY_TERM_UPDATED', term.sourceTerm);
  db.save(d);
  return N.json({ term });
}

export async function DELETE(req) {
  const actor = requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  if (!actor) return N.json({ error: 'Forbidden: SUPER_ADMIN required.' }, { status: 403 });

  const id = req.nextUrl.searchParams.get('id');
  const d = db.get();
  const idx = (d.glossary || []).findIndex((x) => x.id === id);
  if (idx === -1) return N.json({ error: 'Glossary term not found.' }, { status: 404 });

  const [removed] = d.glossary.splice(idx, 1);
  appendAuditLog(d, actor, 'GLOSSARY_TERM_DELETED', removed.sourceTerm);
  db.save(d);
  return N.json({ ok: true });
}
