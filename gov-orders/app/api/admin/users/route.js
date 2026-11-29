import { NextResponse as N } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db';
import {
  appendAuditLog,
  hashPassword,
  requirePermission,
  revokeUserSessions,
  sanitizeUser,
} from '@/lib/auth';
import { PERMISSIONS, VALID_ROLES, normalizeRole } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export function GET() {
  const actor = requirePermission(PERMISSIONS.USERS_MANAGE);
  if (!actor) {
    return N.json({ error: 'Forbidden: SUPER_ADMIN access required.' }, { status: 403 });
  }

  const d = db.get();
  return N.json({
    users: d.users.map(sanitizeUser),
    auditLogs: (d.auditLogs || []).slice(0, 40),
  });
}

export async function POST(req) {
  const actor = requirePermission(PERMISSIONS.USERS_MANAGE);
  if (!actor) {
    return N.json({ error: 'Forbidden: SUPER_ADMIN access required.' }, { status: 403 });
  }

  const b = await req.json();
  const name = String(b.name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const role = normalizeRole(b.role);
  const dept = String(b.dept || '').trim() || 'General Administration';

  if (!name || !email || password.length < 6) {
    return N.json(
      { error: 'Name, valid email, and password (min 6 characters) are required.' },
      { status: 400 }
    );
  }
  if (!VALID_ROLES.includes(role)) {
    return N.json({ error: 'Invalid role specified.' }, { status: 400 });
  }

  const d = db.get();
  if (d.users.some((u) => u.email.toLowerCase() === email)) {
    return N.json({ error: 'A user with that email already exists.' }, { status: 409 });
  }

  const extraPermissions = Array.isArray(b.extraPermissions)
    ? b.extraPermissions.filter((p) => p === PERMISSIONS.ORDERS_PUBLISH)
    : [];

  const created = {
    id: 'u-' + crypto.randomUUID().slice(0, 6),
    name,
    email,
    password: hashPassword(password),
    role,
    dept,
    active: true,
    tokenVersion: 1,
    extraPermissions,
    createdAt: new Date().toISOString(),
  };

  d.users.push(created);
  appendAuditLog(d, actor, 'USER_CREATED', email, `Role: ${role}`);
  db.save(d);

  return N.json({ user: sanitizeUser(created) }, { status: 201 });
}

export async function PATCH(req) {
  const actor = requirePermission(PERMISSIONS.USERS_MANAGE);
  if (!actor) {
    return N.json({ error: 'Forbidden: SUPER_ADMIN access required.' }, { status: 403 });
  }

  const b = await req.json();
  const userId = String(b.userId || '');
  if (!userId) return N.json({ error: 'userId is required.' }, { status: 400 });

  const d = db.get();
  const target = d.users.find((u) => u.id === userId);
  if (!target) return N.json({ error: 'User not found.' }, { status: 404 });

  if (typeof b.active === 'boolean') {
    if (target.id === actor.id && b.active === false) {
      return N.json({ error: 'You cannot deactivate your own active Super Admin account.' }, { status: 400 });
    }
    target.active = b.active;
    if (!b.active) revokeUserSessions(d, target.id);
    appendAuditLog(d, actor, b.active ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', target.email);
  }

  if (b.role) {
    const nextRole = normalizeRole(b.role);
    if (!VALID_ROLES.includes(nextRole)) return N.json({ error: 'Invalid role.' }, { status: 400 });
    if (target.id === actor.id && nextRole !== target.role) {
      return N.json({ error: 'You cannot downgrade your own Super Admin role.' }, { status: 400 });
    }
    target.role = nextRole;
    revokeUserSessions(d, target.id);
    appendAuditLog(d, actor, 'USER_ROLE_CHANGED', target.email, `Role -> ${nextRole}`);
  }

  if (typeof b.dept === 'string' && b.dept.trim()) {
    target.dept = b.dept.trim();
  }

  if (Array.isArray(b.extraPermissions)) {
    target.extraPermissions = b.extraPermissions.filter((p) => p === PERMISSIONS.ORDERS_PUBLISH);
    revokeUserSessions(d, target.id);
    appendAuditLog(
      d,
      actor,
      'USER_PERMISSIONS_UPDATED',
      target.email,
      target.extraPermissions.join(',') || 'none'
    );
  }

  if (typeof b.password === 'string' && b.password.length >= 6) {
    target.password = hashPassword(b.password);
    revokeUserSessions(d, target.id);
    appendAuditLog(d, actor, 'USER_PASSWORD_RESET', target.email);
  }

  db.save(d);
  return N.json({ user: sanitizeUser(target) });
}
