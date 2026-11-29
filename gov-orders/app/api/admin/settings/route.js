import { NextResponse as N } from 'next/server';
import { db } from '@/lib/db';
import { appendAuditLog, requireAuth, requirePermission } from '@/lib/auth';
import { PERMISSIONS } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export function GET() {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Authentication required.' }, { status: 401 });
  const d = db.get();
  return N.json({ config: d.config });
}

export async function PATCH(req) {
  const actor = requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  if (!actor) {
    return N.json({ error: 'Forbidden: SUPER_ADMIN access required.' }, { status: 403 });
  }

  const b = await req.json();
  const d = db.get();
  const cfg = d.config;

  if (Array.isArray(b.departments)) {
    cfg.departments = b.departments.map((x) => String(x).trim()).filter(Boolean);
  }
  if (Array.isArray(b.enabledStates)) {
    cfg.enabledStates = b.enabledStates.map((x) => String(x).trim()).filter(Boolean);
  }
  if (Array.isArray(b.enabledLanguages)) {
    cfg.enabledLanguages = b.enabledLanguages.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof b.sessionTimeoutHours === 'number' && b.sessionTimeoutHours >= 1 && b.sessionTimeoutHours <= 72) {
    cfg.sessionTimeoutHours = b.sessionTimeoutHours;
  }
  if (typeof b.requireSeparatePublisher === 'boolean') {
    cfg.requireSeparatePublisher = b.requireSeparatePublisher;
  }

  appendAuditLog(d, actor, 'SETTINGS_UPDATED', 'system-config');
  db.save(d);
  return N.json({ config: cfg });
}
