import crypto from 'crypto';
import JSZip from 'jszip';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { getGridFSBucket } from '../src/config/db.js';
import { getCollections } from '../src/models/collections.js';
import { saveOriginalToGridFS } from '../src/services/gridfsService.js';
import { resetEndpointRateLimits } from '../src/services/rateLimitService.js';

describe('Phase 5 Security Hardening & Negative Authorization Suite', () => {
  let adminCookie = '';
  let officialCookie = '';
  let reviewerCookie = '';
  let reviewer2Id = '';
  let citizenCookie = '';

  const orderIds: string[] = [];
  const userIds: string[] = [];
  const gridfsIds: string[] = [];

  let deptBOrderId = '';
  let unassignedRevOrderId = '';
  let unpublishedDraftId = '';
  let publishedTxtOrderId = '';

  beforeAll(async () => {
    resetEndpointRateLimits();

    const a = await request(app).post('/api/auth').send({ email: 'admin@gov.in', password: 'admin123' });
    adminCookie = a.headers['set-cookie'][0].split(';')[0];

    const o = await request(app).post('/api/auth').send({ email: 'official@gov.in', password: 'official123' });
    officialCookie = o.headers['set-cookie'][0].split(';')[0];

    const r = await request(app).post('/api/auth').send({ email: 'reviewer@gov.in', password: 'reviewer123' });
    reviewerCookie = r.headers['set-cookie'][0].split(';')[0];

    const c = await request(app).post('/api/auth').send({ email: 'citizen@gov.in', password: 'citizen123' });
    citizenCookie = c.headers['set-cookie'][0].split(';')[0];

    const { orders, users } = await getCollections();
    const r2 = await users.findOne({ email: 'reviewer2@gov.in' });
    reviewer2Id = r2?.id || 'u4';
    const now = new Date().toISOString();

    // Order owned by a DIFFERENT department (Dept. of School Education), assigned to reviewer2
    deptBOrderId = 'sec-deptb-' + crypto.randomUUID().slice(0, 6);
    unassignedRevOrderId = 'sec-rev2-' + crypto.randomUUID().slice(0, 6);
    unpublishedDraftId = 'sec-draft-' + crypto.randomUUID().slice(0, 6);
    publishedTxtOrderId = 'sec-pubtxt-' + crypto.randomUUID().slice(0, 6);
    orderIds.push(deptBOrderId, unassignedRevOrderId, unpublishedDraftId, publishedTxtOrderId);

    const deptBFile = await saveOriginalToGridFS(Buffer.from('Confidential Education Department File', 'utf8'), {
      originalName: 'deptb.txt',
      ext: 'txt',
      mimeType: 'text/plain; charset=utf-8',
      sha256: crypto.createHash('sha256').update(deptBOrderId).digest('hex'),
      uploadedById: 'u0',
    });
    gridfsIds.push(deptBFile.gridfsId);

    const pubTxtFile = await saveOriginalToGridFS(Buffer.from('Public gazette text attachment.', 'utf8'), {
      originalName: 'public.txt',
      ext: 'txt',
      mimeType: 'text/plain; charset=utf-8',
      sha256: crypto.createHash('sha256').update(publishedTxtOrderId).digest('hex'),
      uploadedById: 'u0',
    });
    gridfsIds.push(pubTxtFile.gridfsId);

    await orders.insertMany([
      {
        id: deptBOrderId,
        number: `EDU-${deptBOrderId}`,
        title: 'Restricted Education Dept Circular',
        department: 'Dept. of School Education',
        category: 'Order',
        sourceLanguage: 'en',
        content: 'Internal education department restricted document.',
        states: ['DL'],
        languages: ['en'],
        status: 'review',
        processingStatus: 'processed',
        file: {
          originalName: 'deptb.txt',
          storedName: deptBFile.storedName,
          gridfsId: deptBFile.gridfsId,
          bucket: deptBFile.bucket,
          ext: 'txt',
          mimeType: 'text/plain; charset=utf-8',
          sha256: crypto.createHash('sha256').update(deptBOrderId).digest('hex'),
        },
        translations: {
          en: { title: 'Edu', text: 'Restricted', status: 'pending' },
        },
        createdById: 'u0',
        assignedReviewerId: reviewer2Id,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: unassignedRevOrderId,
        number: `REV2-${unassignedRevOrderId}`,
        title: 'Unassigned Order For Reviewer 2',
        department: 'Dept. of Health & Family Welfare',
        category: 'Order',
        sourceLanguage: 'en',
        content: 'Assigned strictly to reviewer 2.',
        states: ['DL'],
        languages: ['en'],
        status: 'review',
        processingStatus: 'processed',
        translations: {
          en: { title: 'Rev2', text: 'Restricted to rev2', status: 'approved' },
        },
        createdById: 'u1',
        assignedReviewerId: reviewer2Id,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: unpublishedDraftId,
        number: `DRFT-${unpublishedDraftId}`,
        title: 'Secret Unpublished Draft',
        department: 'Dept. of Health & Family Welfare',
        category: 'Order',
        sourceLanguage: 'en',
        content: 'Citizens must never view this draft.',
        states: ['DL'],
        languages: ['en'],
        status: 'draft',
        translations: {},
        createdById: 'u1',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: publishedTxtOrderId,
        number: `PUB-${publishedTxtOrderId}`,
        title: 'Published Citizen Notice',
        department: 'Dept. of Health & Family Welfare',
        category: 'Order',
        sourceLanguage: 'en',
        content: 'Public gazette text attachment.',
        states: ['DL'],
        languages: ['en'],
        status: 'published',
        publishedAt: now,
        file: {
          originalName: 'public.txt',
          storedName: pubTxtFile.storedName,
          gridfsId: pubTxtFile.gridfsId,
          bucket: pubTxtFile.bucket,
          ext: 'txt',
          mimeType: 'text/plain; charset=utf-8',
          sha256: crypto.createHash('sha256').update(publishedTxtOrderId).digest('hex'),
        },
        translations: { en: { title: 'Published', text: 'Public text', status: 'approved' } },
        createdById: 'u1',
        createdAt: now,
        updatedAt: now,
      },
    ]);
  });

  afterAll(async () => {
    resetEndpointRateLimits();
    const { orders, users, jobs, documentVersions, idempotencyKeys, documentChunks, enquiries } = await getCollections();
    if (orderIds.length) {
      await orders.deleteMany({ id: { $in: orderIds } });
      await jobs.deleteMany({ orderId: { $in: orderIds } });
      await documentVersions.deleteMany({ orderId: { $in: orderIds } });
      await idempotencyKeys.deleteMany({ orderId: { $in: orderIds } });
      await documentChunks.deleteMany({ orderId: { $in: orderIds } });
    }
    if (userIds.length) {
      await users.deleteMany({ id: { $in: userIds } });
    }
    await enquiries.deleteMany({ email: 'ratelimit-sec@example.com' });
    if (gridfsIds.length) {
      const bucket = await getGridFSBucket();
      for (const gid of gridfsIds) {
        try {
          await bucket.delete(new ObjectId(gid));
        } catch {}
      }
    }
  });

  it('denies unauthenticated access (401) across all protected API routes', async () => {
    const endpoints: Array<[string, string]> = [
      ['get', '/api/v1/orders'],
      ['get', `/api/v1/orders/${deptBOrderId}`],
      ['patch', `/api/v1/orders/${deptBOrderId}`],
      ['get', `/api/v1/documents/${deptBOrderId}/file`],
      ['post', '/api/v1/documents/check-duplicate'],
      ['get', '/api/v1/admin/users'],
      ['get', '/api/v1/admin/settings'],
      ['get', '/api/v1/admin/analytics'],
      ['get', '/api/v1/admin/glossary'],
      ['get', '/api/v1/admin/audit-logs'],
      ['get', '/api/v1/translation-memory'],
      ['get', '/api/v1/jobs'],
      ['post', '/api/v1/ai/ask'],
      ['get', '/api/v1/citizen/preferences'],
    ];

    for (const [method, url] of endpoints) {
      const res = await (request(app) as any)[method](url);
      expect(res.status, `Expected 401 on ${method.toUpperCase()} ${url}`).toBe(401);
    }
  });

  it('blocks Citizens from all admin, staff, settings, analytics, glossary, TM, jobs, and AI diagnostics endpoints (403)', async () => {
    const forbiddenForCitizen: Array<[string, string]> = [
      ['get', '/api/v1/admin/users'],
      ['post', '/api/v1/admin/users'],
      ['patch', '/api/v1/admin/users'],
      ['get', '/api/v1/admin/settings'],
      ['patch', '/api/v1/admin/settings'],
      ['get', '/api/v1/admin/analytics'],
      ['get', '/api/v1/admin/glossary'],
      ['get', '/api/v1/admin/audit-logs'],
      ['get', '/api/v1/admin/audit-logs/verify'],
      ['get', '/api/v1/translation-memory'],
      ['get', '/api/v1/jobs'],
      ['post', '/api/v1/documents/check-duplicate'],
      ['get', '/api/v1/ai/diagnostics'],
      ['post', '/api/v1/ai/reindex'],
      ['get', '/api/v1/orders'],
      ['get', `/api/v1/orders/${unpublishedDraftId}`],
      ['get', `/api/v1/documents/${deptBOrderId}/file`],
    ];

    for (const [method, url] of forbiddenForCitizen) {
      const res = await (request(app) as any)[method](url).set('Cookie', citizenCookie);
      expect(res.status, `Expected 403 for citizen on ${method.toUpperCase()} ${url}`).toBe(403);
    }

    // Citizens also cannot fetch unpublished documents via public endpoints
    const pubDraft = await request(app).get(`/api/public/doc/${unpublishedDraftId}`);
    expect(pubDraft.status).toBe(404);
    const pubDraftFile = await request(app).get(`/api/public/${unpublishedDraftId}/file`);
    expect(pubDraftFile.status).toBe(404);
  });

  it('enforces department-level access for Officials & prevents cross-department metadata leaks', async () => {
    // Official in Dept. of Health cannot read, update, or download Dept. of School Education order
    expect((await request(app).get(`/api/v1/orders/${deptBOrderId}`).set('Cookie', officialCookie)).status).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/orders/${deptBOrderId}`)
          .set('Cookie', officialCookie)
          .send({ action: 'metadata', title: 'Hijacked' })
      ).status
    ).toBe(403);
    expect((await request(app).get(`/api/v1/documents/${deptBOrderId}/file`).set('Cookie', officialCookie)).status).toBe(403);

    // List endpoint omits Dept B order
    const listRes = await request(app).get('/api/v1/orders?limit=100').set('Cookie', officialCookie);
    expect(listRes.status).toBe(200);
    const ids = (listRes.body.data.items || []).map((x: { id: string }) => x.id);
    expect(ids).not.toContain(deptBOrderId);

    // Duplicate SHA-256 check masks Dept B title & order ID
    const deptBHash = crypto.createHash('sha256').update(deptBOrderId).digest('hex');
    const dupRes = await request(app)
      .post('/api/v1/documents/check-duplicate')
      .set('Cookie', officialCookie)
      .send({ sha256: deptBHash });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.duplicate.restricted).toBe(true);
    expect(dupRes.body.data.duplicate.id).toBeNull();
    expect(dupRes.body.data.duplicate.title).not.toContain('School Education');
  });

  it('enforces assigned-document isolation and blocks unauthorized publishing for Reviewers', async () => {
    // Reviewer 1 cannot read, edit, approve, or download an order assigned to Reviewer 2
    expect((await request(app).get(`/api/v1/orders/${unassignedRevOrderId}`).set('Cookie', reviewerCookie)).status).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/orders/${unassignedRevOrderId}`)
          .set('Cookie', reviewerCookie)
          .send({ action: 'approve', lang: 'en' })
      ).status
    ).toBe(403);
    expect((await request(app).get(`/api/v1/documents/${unassignedRevOrderId}/file`).set('Cookie', reviewerCookie)).status).toBe(403);

    // Reviewer 1 cannot publish even an order assigned to themselves (tested on created order)
    const { orders } = await getCollections();
    await orders.updateOne({ id: unassignedRevOrderId }, { $set: { assignedReviewerId: 'u2' } });
    const revPubAttempt = await request(app)
      .patch(`/api/v1/orders/${unassignedRevOrderId}`)
      .set('Cookie', reviewerCookie)
      .send({ action: 'publish' });
    expect(revPubAttempt.status).toBe(403);
  });

  it('enforces expired, tampered, and revoked sessions plus tokenVersion invalidation on deactivation', async () => {
    // Session cookie payload must not expose PII (email/name)
    const cookieVal = citizenCookie.replace(/^session=/, '');
    const decodedPayload = JSON.parse(Buffer.from(cookieVal.split('.')[0], 'base64url').toString('utf8'));
    expect(decodedPayload.c).toBeUndefined();
    expect(decodedPayload.email).toBeUndefined();

    // Tampered signature rejected
    const [b64, sig] = cookieVal.split('.');
    const badSig = sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A');
    expect((await request(app).get('/api/v1/citizen/preferences').set('Cookie', `session=${b64}.${badSig}`)).status).toBe(401);

    // Create temp user -> login -> force DB session expiry -> rejected 401
    const tempEmail = `sec-temp-${Date.now()}@example.com`;
    const mk = await request(app)
      .post('/api/v1/admin/users')
      .set('Cookie', adminCookie)
      .send({
        name: 'Temp Security User',
        email: tempEmail,
        password: 'Password!123',
        role: 'CITIZEN',
      });
    expect(mk.status).toBe(201);
    const tempUserId = mk.body.data.user.id;
    userIds.push(tempUserId);

    const loginTemp = await request(app).post('/api/auth').send({ email: tempEmail, password: 'Password!123' });
    expect(loginTemp.status).toBe(200);
    const tempCookie = loginTemp.headers['set-cookie'][0].split(';')[0];

    const { sessions } = await getCollections();
    const tempSid = JSON.parse(Buffer.from(tempCookie.replace('session=', '').split('.')[0], 'base64url').toString('utf8')).sid;
    await sessions.updateOne({ sid: tempSid }, { $set: { exp: Date.now() - 5000 } });
    expect((await request(app).get('/api/v1/citizen/preferences').set('Cookie', tempCookie)).status).toBe(401);

    // Fresh login -> deactivate user -> tokenVersion & session revoked immediately -> 401
    const login2 = await request(app).post('/api/auth').send({ email: tempEmail, password: 'Password!123' });
    const tempCookie2 = login2.headers['set-cookie'][0].split(';')[0];
    expect((await request(app).get('/api/v1/citizen/preferences').set('Cookie', tempCookie2)).status).toBe(200);

    const deact = await request(app)
      .patch('/api/v1/admin/users')
      .set('Cookie', adminCookie)
      .send({ userId: tempUserId, active: false });
    expect(deact.status).toBe(200);
    expect((await request(app).get('/api/v1/citizen/preferences').set('Cookie', tempCookie2)).status).toBe(401);
  });

  it('rejects malicious file uploads (PDF polyglot, DOCX zip-slip/macro, PE binary, path traversal) & unsafe inline rendering', async () => {
    // 1. HTML/JS polyglot pretending to be PDF
    const polyglotPdf = Buffer.from('<html><script>alert(1)</script></html>%PDF-1.4\n%%EOF', 'utf8');
    const polyRes = await request(app)
      .post('/api/v1/documents/upload')
      .set('Cookie', officialCookie)
      .field('number', 'SEC-POLY-1')
      .field('title', 'Polyglot PDF')
      .field('states', JSON.stringify(['DL']))
      .field('languages', JSON.stringify(['en']))
      .attach('file', polyglotPdf, { filename: '../../evil.pdf', contentType: 'application/pdf' });
    expect(polyRes.status).toBe(400);

    // 2. DOCX archive with path traversal entry (`../../pwned.txt`)
    const badZip = new JSZip();
    badZip.file('[Content_Types].xml', '<Types/>');
    badZip.file('word/document.xml', '<w:document/>');
    badZip.file('../../pwned.txt', 'zip slip');
    const badZipBuf = await badZip.generateAsync({ type: 'nodebuffer' });

    const zipRes = await request(app)
      .post('/api/v1/documents/upload')
      .set('Cookie', officialCookie)
      .field('number', 'SEC-ZIP-1')
      .field('title', 'Zip Slip DOCX')
      .field('states', JSON.stringify(['DL']))
      .field('languages', JSON.stringify(['en']))
      .attach('file', badZipBuf, {
        filename: 'slip.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    expect(zipRes.status).toBe(400);

    // 3. PE executable / null-byte disguised as TXT
    const exeBuf = Buffer.from('MZ\x90\x00This program cannot be run in DOS mode', 'latin1');
    const exeRes = await request(app)
      .post('/api/v1/documents/upload')
      .set('Cookie', officialCookie)
      .field('number', 'SEC-EXE-1')
      .field('title', 'Disguised Binary')
      .field('states', JSON.stringify(['DL']))
      .field('languages', JSON.stringify(['en']))
      .attach('file', exeBuf, { filename: 'payload.txt', contentType: 'text/plain' });
    expect(exeRes.status).toBe(400);

    // 4. Published TXT download requesting `disposition=inline` MUST force `attachment` + sandbox CSP
    const dl = await request(app).get(`/api/public/${publishedTxtOrderId}/file?disposition=inline`);
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toMatch(/^attachment;/i);
    expect(dl.headers['content-security-policy']).toContain('sandbox');
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
  });

  it('enforces CSRF protection, security headers, strict mass-assignment rejection, rate limiting & audit integrity', async () => {
    // 1. CSRF cross-site and rogue Origin checks
    const crossSite = await request(app)
      .post('/api/v1/citizen/search-history')
      .set('Cookie', citizenCookie)
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ query: 'csrf test' });
    expect(crossSite.status).toBe(403);
    expect(crossSite.body.errorCode).toBe('CSRF_CROSS_SITE_BLOCKED');

    const badOrigin = await request(app)
      .patch('/api/v1/citizen/preferences')
      .set('Cookie', citizenCookie)
      .set('Origin', 'https://attacker.example.com')
      .send({ fontScale: 'lg' });
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.errorCode).toBe('CSRF_ORIGIN_BLOCKED');

    // Security headers present
    const hRes = await request(app).get('/api/v1/health');
    expect(hRes.headers['x-content-type-options']).toBe('nosniff');
    expect(hRes.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(hRes.headers['x-permitted-cross-domain-policies']).toBe('none');
    expect(hRes.headers['content-security-policy']).toContain("default-src 'none'");

    // 2. Mass assignment blocked (strict Zod rejects injected unknown fields on admin/users)
    const massAdmin = await request(app)
      .patch('/api/v1/admin/users')
      .set('Cookie', adminCookie)
      .send({ userId: 'u3', active: true, tokenVersion: 999, arbitraryField: 'hack' });
    expect(massAdmin.status).toBe(400);
    expect(massAdmin.body.errorCode).toBe('VALIDATION_ERROR');

    // Mass assignment on order create ignores `status: 'published'` and `department` override for officials
    const spoofOrder = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', officialCookie)
      .send({
        number: 'SEC-SPOOF-1',
        title: 'Spoof Attempt Order',
        department: 'Dept. of School Education',
        content: 'Testing mass assignment protection.',
        states: ['DL'],
        languages: ['en'],
        saveAsDraft: true,
        status: 'published',
        publishedBy: 'Evil Spoofer',
      });
    expect(spoofOrder.status).toBe(200);
    const created = spoofOrder.body.data;
    orderIds.push(created.id);
    expect(created.status).toBe('draft');
    expect(created.department).toBe('Dept. of Health & Family Welfare');
    expect(created.publishedBy).toBeUndefined();

    // 3. Audit log hash-chain verification works and denies unprivileged users
    expect((await request(app).get('/api/v1/admin/audit-logs/verify').set('Cookie', officialCookie)).status).toBe(403);
    const auditVerify = await request(app).get('/api/v1/admin/audit-logs/verify').set('Cookie', adminCookie);
    expect(auditVerify.status).toBe(200);
    expect(auditVerify.body.data.valid).toBe(true);

    // 4. Rate limiting on public enquiries returns 429 after 20 requests
    resetEndpointRateLimits();
    let hit429 = false;
    for (let i = 0; i < 22; i++) {
      const r = await request(app).post('/api/public/enquiries').send({
        name: 'Rate Limit Check',
        email: 'ratelimit-sec@example.com',
        subject: `Rate Test ${i}`,
        message: 'Testing security rate limit enforcement threshold cleanly.',
      });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
    resetEndpointRateLimits();
  });
});
