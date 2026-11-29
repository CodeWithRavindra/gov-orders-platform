import { NextResponse as N } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db';
import { appendAuditLog, requireAuth } from '@/lib/auth';
import { PERMISSIONS, ROLES, canAccessOrder, hasPermission } from '@/lib/rbac';
import { detectSourceLanguage, translateFields } from '@/lib/translate';
import { enqueueTranslationJob } from '@/lib/translationJobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export function GET() {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Sign in required' }, { status: 401 });

  if (u.role === ROLES.CITIZEN) {
    return N.json(
      { error: 'Forbidden: Citizens can only access published public documents.' },
      { status: 403 }
    );
  }

  const d = db.get();
  const visible = d.orders
    .filter((o) => canAccessOrder(u, o))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return N.json(visible);
}

export async function POST(req) {
  const u = requireAuth();
  if (!u) return N.json({ error: 'Sign in required' }, { status: 401 });

  if (!hasPermission(u, PERMISSIONS.ORDERS_CREATE)) {
    return N.json(
      { error: 'Forbidden: Only authorized Government Officials or Super Admins can upload orders.' },
      { status: 403 }
    );
  }

  const b = await req.json();
  const miss = ['title', 'number', 'department', 'content'].find((k) => !String(b[k] || '').trim());
  if (miss) return N.json({ error: `${miss} is required.` }, { status: 400 });
  if (!b.states?.length || !b.languages?.length) {
    return N.json({ error: 'Choose at least one state and one language.' }, { status: 400 });
  }

  const d = db.get();
  const department =
    u.role === ROLES.GOVERNMENT_OFFICIAL && u.dept ? u.dept : String(b.department).trim();

  let assignedReviewerId = null;
  let assignedReviewerName = null;
  if (b.assignedReviewerId && hasPermission(u, PERMISSIONS.REVIEWER_ASSIGN)) {
    const rev = d.users.find(
      (x) => x.id === b.assignedReviewerId && x.role === ROLES.TRANSLATION_REVIEWER && x.active !== false
    );
    if (!rev) return N.json({ error: 'Invalid or inactive reviewer selected.' }, { status: 400 });
    assignedReviewerId = rev.id;
    assignedReviewerName = rev.name;
  }

  const detected = detectSourceLanguage(`${b.title}\n\n${b.content}`);
  const requestedSource = String(b.sourceLanguage || 'auto').trim();
  const sourceLanguage = !requestedSource || requestedSource === 'auto' ? detected.code : requestedSource;

  const useBackground =
    b.asyncTranslation === true || b.content.length > 1500 || b.languages.length > 2;

  const now = new Date().toISOString();
  const tr = {};
  if (useBackground) {
    for (const l of b.languages) {
      tr[l] = {
        sourceTitle: b.title.trim(),
        sourceText: b.content,
        sourceLanguage,
        title: '',
        text: '',
        status: 'pending',
        provider: 'Queued',
        engine: 'Queued',
        model: 'background-job',
        paragraphs: [],
        error: null,
        createdAt: now,
        updatedAt: now,
      };
    }
  } else {
    await Promise.all(
      b.languages.map(async (l) => {
        tr[l] = await translateFields(b.title, b.content, l, sourceLanguage, {
          preferredProvider: b.provider || null,
        });
      })
    );
  }

  const o = {
    id: crypto.randomUUID().slice(0, 8),
    number: b.number.trim(),
    title: b.title.trim(),
    description: String(b.description || '').trim(),
    department,
    category: b.category || 'Order',
    issueDate: String(b.issueDate || '').trim(),
    effectiveDate: String(b.effectiveDate || '').trim(),
    sourceLanguage,
    detectedSourceLanguage: detected,
    content: b.content,
    states: b.states,
    languages: b.languages,
    status: 'review',
    processingStatus: 'processed',
    processingError: null,
    file: null,
    translations: tr,
    createdBy: u.name,
    createdById: u.id,
    assignedReviewerId,
    assignedReviewerName,
    publicationRequested: false,
    lastJobId: null,
    createdAt: now,
    publishedAt: null,
  };

  const fresh = db.get();
  fresh.orders.push(o);
  appendAuditLog(fresh, u, 'ORDER_CREATED', o.number, `Source: ${sourceLanguage}, Targets: ${o.languages.join(',')}`);
  db.save(fresh);

  if (useBackground) {
    const job = enqueueTranslationJob({
      orderId: o.id,
      targetLanguages: b.languages,
      actor: u,
      preferredProvider: b.provider || null,
    });
    o.lastJobId = job.id;
    return N.json({ ...o, job }, { status: 202 });
  }

  return N.json(o);
}
