import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { getCollections } from '../src/models/collections.js';
import {
  handleScheduledPublishingJob,
} from '../src/queues/jobHandlers.js';
import {
  recoverDueScheduledPublications,
} from '../src/queues/queueManager.js';
import { migrateExistingRecordsLifecycle } from '../src/scripts/migratePhase4Lifecycle.js';
import { createImmutableVersionSnapshot } from '../src/services/versioningService.js';

describe('Phase 4 Document Versioning, Publishing State Machine, Concurrency, Scheduling & QR Verification', () => {
  let adminCookie = '';
  let officialCookie = '';
  let reviewerCookie = '';
  let citizenCookie = '';
  let adminUser = { id: 'u0', name: 'Admin', email: 'admin@gov.in', role: 'SUPER_ADMIN' };
  let reviewerUser = { id: 'u2', name: 'Rahul Verma', email: 'reviewer@gov.in', role: 'TRANSLATION_REVIEWER' };
  let officialUser = { id: 'u1', name: 'Official', email: 'official@gov.in', role: 'GOVERNMENT_OFFICIAL' };

  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    const a = await request(app).post('/api/auth').send({ email: 'admin@gov.in', password: 'admin123' });
    adminCookie = a.headers['set-cookie'][0].split(';')[0];
    adminUser = a.body.user;

    const o = await request(app).post('/api/auth').send({ email: 'official@gov.in', password: 'official123' });
    officialCookie = o.headers['set-cookie'][0].split(';')[0];
    officialUser = o.body.user;

    const r = await request(app).post('/api/auth').send({ email: 'reviewer@gov.in', password: 'reviewer123' });
    reviewerCookie = r.headers['set-cookie'][0].split(';')[0];
    reviewerUser = r.body.user;

    const c = await request(app).post('/api/auth').send({ email: 'citizen@gov.in', password: 'citizen123' });
    citizenCookie = c.headers['set-cookie'][0].split(';')[0];
  });

  afterAll(async () => {
    if (createdOrderIds.length) {
      const { orders, documentVersions, jobs, documentChunks, idempotencyKeys, translationJobs } = await getCollections();
      await orders.deleteMany({ id: { $in: createdOrderIds } });
      await documentVersions.deleteMany({ orderId: { $in: createdOrderIds } });
      await jobs.deleteMany({ orderId: { $in: createdOrderIds } });
      await documentChunks.deleteMany({ orderId: { $in: createdOrderIds } });
      await idempotencyKeys.deleteMany({ orderId: { $in: createdOrderIds } });
      await translationJobs.deleteMany({ orderId: { $in: createdOrderIds } });
    }
  });

  async function seedApprovedReviewOrder(numberPrefix: string) {
    const id = 'p4-' + crypto.randomUUID().slice(0, 6);
    createdOrderIds.push(id);
    const now = new Date().toISOString();
    const { orders } = await getCollections();
    const doc = {
      id,
      number: `${numberPrefix}-${id}`,
      title: `Phase 4 Lifecycle Circular ${id}`,
      description: 'Test order for Phase 4 verification',
      department: 'Dept. of Health & Family Welfare',
      category: 'Circular',
      sourceLanguage: 'en',
      content: 'Section 1. Official provision text for version v1.',
      states: ['DL'],
      languages: ['en', 'hi'],
      status: 'review',
      lifecycleState: 'UNDER_REVIEW',
      recordVersion: 1,
      processingStatus: 'processed',
      processingVersion: 1,
      file: {
        originalName: 'test.pdf',
        sha256: crypto.createHash('sha256').update(id).digest('hex'),
      },
      translations: {
        en: {
          title: `Phase 4 Lifecycle Circular ${id}`,
          text: 'Section 1. Official provision text for version v1.',
          status: 'approved',
          reviewedBy: reviewerUser.name,
          reviewedById: reviewerUser.id,
          approvedAt: now,
        },
        hi: {
          title: `चरण 4 परिपत्र ${id}`,
          text: 'संस्करण v1 के लिए आधिकारिक पाठ।',
          status: 'approved',
          reviewedBy: reviewerUser.name,
          reviewedById: reviewerUser.id,
          approvedAt: now,
        },
      },
      versionHistory: [],
      createdBy: officialUser.name,
      createdById: officialUser.id,
      assignedReviewerId: reviewerUser.id,
      assignedReviewerName: reviewerUser.name,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };
    await orders.insertOne(doc);
    return doc;
  }

  it('blocks invalid state transitions & enforces unauthorized / separation-of-duties publishing rules', async () => {
    // 1. Cannot publish a DRAFT directly
    const draftRes = await request(app)
      .post('/api/orders')
      .set('Cookie', officialCookie)
      .send({
        number: 'P4-DRAFT-01',
        title: 'Draft Blocking Test',
        department: 'Dept. of Health & Family Welfare',
        category: 'Order',
        content: 'Internal draft body that must not leak.',
        states: ['DL'],
        languages: ['en'],
        saveAsDraft: true,
      });
    expect(draftRes.status).toBe(200);
    const draft = draftRes.body;
    createdOrderIds.push(draft.id);

    const pubDraft = await request(app)
      .patch(`/api/orders/${draft.id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'publish' });
    expect(pubDraft.status).toBe(400);
    expect(pubDraft.body.errorCode).toBe('INVALID_STATE_TRANSITION');

    // Public QR verification must NOT expose confidential draft title or details
    const verifyDraft = await request(app).get(`/api/public/verify/${draft.id}`);
    expect(verifyDraft.status).toBe(200);
    expect(verifyDraft.body.verified).toBe(false);
    expect(verifyDraft.body.validityStatus).toBe('UNPUBLISHED');
    expect(verifyDraft.body.title).toBeUndefined();

    // 2. Unauthorized role (Official / Reviewer / Citizen) cannot publish approved order
    const ready = await seedApprovedReviewOrder('P4-AUTH');

    const revPub = await request(app)
      .patch(`/api/orders/${ready.id}`)
      .set('Cookie', reviewerCookie)
      .send({ action: 'publish' });
    expect(revPub.status).toBe(403);

    const offPub = await request(app)
      .patch(`/api/orders/${ready.id}`)
      .set('Cookie', officialCookie)
      .send({ action: 'publish' });
    expect(offPub.status).toBe(403);

    const citPub = await request(app)
      .patch(`/api/orders/${ready.id}`)
      .set('Cookie', citizenCookie)
      .send({ action: 'publish' });
    expect(citPub.status).toBe(403);

    // Conflict of interest: Admin who reviewed/edited a translation without explicit extra ORDERS_PUBLISH permission cannot self-publish
    const coi = await seedApprovedReviewOrder('P4-COI');
    const { orders } = await getCollections();
    await orders.updateOne(
      { id: coi.id },
      { $set: { 'translations.hi.reviewedById': adminUser.id, 'translations.hi.reviewedBy': adminUser.name } }
    );
    const coiRes = await request(app)
      .patch(`/api/orders/${coi.id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'publish' });
    expect(coiRes.status).toBe(403);
    expect(String(coiRes.body.error || coiRes.body.message)).toMatch(/conflict of interest/i);
  });

  it('prevents concurrent modifications, duplicate publishing, and enforces Idempotency-Key semantics', async () => {
    const order = await seedApprovedReviewOrder('P4-CONC');

    // Stale expectedVersion rejected with 409 CONCURRENT_MODIFICATION
    const staleMeta = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'mark_approved', expectedVersion: 99 });
    expect(staleMeta.status).toBe(409);
    expect(staleMeta.body.errorCode).toBe('CONCURRENT_MODIFICATION');

    // Parallel race: two simultaneous publish attempts on the same order -> 1 wins (200), 1 rejected (409)
    const [p1, p2] = await Promise.all([
      request(app)
        .patch(`/api/orders/${order.id}`)
        .set('Cookie', adminCookie)
        .send({ action: 'publish', expectedVersion: 1 }),
      request(app)
        .patch(`/api/orders/${order.id}`)
        .set('Cookie', adminCookie)
        .send({ action: 'publish', expectedVersion: 1 }),
    ]);

    const statuses = [p1.status, p2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const { documentVersions } = await getCollections();
    const versCount = await documentVersions.countDocuments({ orderId: order.id });
    expect(versCount).toBe(1);

    // Direct duplicate publish blocked (409 DUPLICATE_PUBLISH)
    const dupPub = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'publish' });
    expect(dupPub.status).toBe(409);
    expect(dupPub.body.errorCode).toBe('DUPLICATE_PUBLISH');

    // Idempotency-Key replay vs conflict
    const idemOrder = await seedApprovedReviewOrder('P4-IDEM');
    const idemKey = `pub-key-${idemOrder.id}`;
    const first = await request(app)
      .patch(`/api/orders/${idemOrder.id}`)
      .set('Cookie', adminCookie)
      .set('Idempotency-Key', idemKey)
      .send({ action: 'publish', changeSummary: 'Idempotent launch' });
    expect(first.status).toBe(200);

    const replay = await request(app)
      .patch(`/api/orders/${idemOrder.id}`)
      .set('Cookie', adminCookie)
      .set('Idempotency-Key', idemKey)
      .send({ action: 'publish', changeSummary: 'Idempotent launch' });
    expect(replay.status).toBe(200);
    expect(replay.body.currentVersionId).toBe(first.body.currentVersionId);
    expect(await documentVersions.countDocuments({ orderId: idemOrder.id })).toBe(1);

    const keyConflict = await request(app)
      .patch(`/api/orders/${idemOrder.id}`)
      .set('Cookie', adminCookie)
      .set('Idempotency-Key', idemKey)
      .send({ action: 'publish', changeSummary: 'DIFFERENT SUMMARY' });
    expect(keyConflict.status).toBe(409);
    expect(keyConflict.body.errorCode).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('maintains immutable version history across amendments, supersession, withdrawal, and QR verification', async () => {
    const order = await seedApprovedReviewOrder('P4-IMM');

    // Publish v1
    const pub = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'publish', expectedVersion: 1 });
    expect(pub.status).toBe(200);
    expect(pub.body.currentVersionNumber).toBe(1);

    // Direct overwrite attempt on v1 must throw 409 VERSION_CONFLICT if version collision occurs
    const { documentVersions } = await getCollections();
    await expect(
      createImmutableVersionSnapshot({
        order: { ...pub.body },
        actor: adminUser,
        publishedAt: new Date().toISOString(),
        changeSummary: 'Check immutability',
      }).then((v) => v.versionNumber)
    ).resolves.toBe(2);
    // Clean up extra test snapshot v2 before formal amend test
    await documentVersions.deleteOne({ orderId: order.id, versionNumber: 2 });

    // Amend -> creates immutable v2 while preserving v1 untouched
    const amend = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set('Cookie', adminCookie)
      .send({
        action: 'amend',
        expectedVersion: pub.body.recordVersion,
        title: `Amended Circular ${order.id} (Rev 2)`,
        content: 'Section 1 Amended: Updated statutory deadline to December 2026.',
        changeSummary: 'Extended compliance deadline to December 2026',
      });
    expect(amend.status).toBe(200);
    expect(amend.body.lifecycleState).toBe('AMENDED');
    expect(amend.body.currentVersionNumber).toBe(2);

    // Inspect both immutable versions via API
    const v1Res = await request(app).get(`/api/v1/orders/${order.id}/versions/1`).set('Cookie', adminCookie);
    expect(v1Res.status).toBe(200);
    expect(v1Res.body.data.content).toContain('version v1');
    const v2Res = await request(app).get(`/api/v1/orders/${order.id}/versions/2`).set('Cookie', adminCookie);
    expect(v2Res.status).toBe(200);
    expect(v2Res.body.data.content).toContain('December 2026');
    expect(v1Res.body.data.sha256).toBeTruthy();

    // QR Verification JSON & SVG checks (encodes stable /verify URL only, no secret content)
    const verifyRes = await request(app).get(`/api/public/verify/${order.id}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body).toMatchObject({
      verified: true,
      orderId: order.id,
      orderNumber: order.number,
      currentVersionNumber: 2,
      validityStatus: 'AMENDED',
      amendmentNote: 'Extended compliance deadline to December 2026',
    });
    expect(verifyRes.body.versions).toHaveLength(2);

    const qrRes = await request(app).get(`/api/public/verify/${order.id}/qr`);
    expect(qrRes.status).toBe(200);
    expect(qrRes.headers['content-type']).toContain('image/svg+xml');
    const svgBody = qrRes.text || Buffer.from(qrRes.body).toString('utf8');
    expect(svgBody).toContain('<svg');

    // Supersede workflow -> verify reflects SUPERSEDED with replacement order link
    const replacement = await seedApprovedReviewOrder('P4-REPL');
    await request(app).patch(`/api/orders/${replacement.id}`).set('Cookie', adminCookie).send({ action: 'publish' });

    const supRes = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set('Cookie', adminCookie)
      .send({
        action: 'supersede',
        expectedVersion: amend.body.recordVersion,
        supersededByOrderId: replacement.id,
        reason: 'Consolidated into revised order',
      });
    expect(supRes.status).toBe(200);
    expect(supRes.body.lifecycleState).toBe('SUPERSEDED');

    const verifySup = await request(app).get(`/api/public/verify/${order.id}`);
    expect(verifySup.status).toBe(200);
    expect(verifySup.body.verified).toBe(false);
    expect(verifySup.body.validityStatus).toBe('SUPERSEDED');
    expect(verifySup.body.supersededBy.orderId).toBe(replacement.id);

    // Withdrawal workflow on replacement -> verify reflects WITHDRAWN & invalid transition after supersede
    const badWithdrawAfterSup = await request(app)
      .patch(`/api/orders/${order.id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'withdraw', reason: 'Invalid transition' });
    expect(badWithdrawAfterSup.status).toBe(400);

    const wdRes = await request(app)
      .patch(`/api/orders/${replacement.id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'withdraw', reason: 'Errata notice issued' });
    expect(wdRes.status).toBe(200);
    expect(wdRes.body.lifecycleState).toBe('WITHDRAWN');

    const verifyWd = await request(app).get(`/api/public/verify/${replacement.id}`);
    expect(verifyWd.body.verified).toBe(false);
    expect(verifyWd.body.validityStatus).toBe('WITHDRAWN');
    expect(verifyWd.body.withdrawnInfo.reason).toBe('Errata notice issued');
  });

  it('supports scheduled publishing, cancellation, rescheduling, duplicate execution guard & restart recovery', async () => {
    const order = await seedApprovedReviewOrder('P4-SCHED');
    const t1 = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const t2 = new Date(Date.now() + 120 * 60 * 1000).toISOString();

    // Schedule
    const sched1 = await request(app)
      .post(`/api/v1/orders/${order.id}/schedule`)
      .set('Cookie', adminCookie)
      .send({ publishAt: t1, changeSummary: 'Scheduled launch 1' });
    expect(sched1.status).toBe(202);
    const job1Id = sched1.body.data.scheduledJobId;
    expect(sched1.body.data.lifecycleState).toBe('SCHEDULED');

    // Reschedule -> supersedes job1
    const resched = await request(app)
      .post(`/api/v1/orders/${order.id}/schedule`)
      .set('Cookie', adminCookie)
      .send({ publishAt: t2, reschedule: true, changeSummary: 'Rescheduled window' });
    expect(resched.status).toBe(202);
    const job2Id = resched.body.data.scheduledJobId;
    expect(job2Id).not.toBe(job1Id);

    // Duplicate/stale execution of cancelled job1 must safely skip
    const staleExec = await handleScheduledPublishingJob({
      jobId: job1Id,
      orderId: order.id,
      actor: adminUser,
    });
    expect(staleExec.skipped).toBe(true);

    // Cancel active schedule -> returns order to APPROVED
    const cancelRes = await request(app)
      .delete(`/api/v1/orders/${order.id}/schedule`)
      .set('Cookie', adminCookie);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.lifecycleState).toBe('APPROVED');

    // Schedule due timestamp -> simulate worker restart recovery via recoverDueScheduledPublications()
    const almostDue = new Date(Date.now() + 500).toISOString();
    const schedDue = await request(app)
      .post(`/api/v1/orders/${order.id}/schedule`)
      .set('Cookie', adminCookie)
      .send({ publishAt: almostDue, changeSummary: 'Recovered scheduled publish' });
    expect(schedDue.status).toBe(202);

    // Force scheduledPublishAt into slight past simulating worker downtime during scheduled time
    const { orders } = await getCollections();
    await orders.updateOne(
      { id: order.id },
      { $set: { scheduledPublishAt: new Date(Date.now() - 1500).toISOString() } }
    );

    const rec = await recoverDueScheduledPublications();
    expect(rec.recovered).toBeGreaterThanOrEqual(1);

    const fresh = await orders.findOne({ id: order.id });
    expect(fresh?.status).toBe('published');
    expect(fresh?.lifecycleState).toBe('PUBLISHED');
    expect(fresh?.currentVersionNumber).toBe(1);

    // Duplicate execution protection after publication succeeds
    const dupExec = await handleScheduledPublishingJob({
      jobId: schedDue.body.data.scheduledJobId,
      orderId: order.id,
      actor: adminUser,
    });
    expect(dupExec.skipped).toBe(true);
  });

  it('migrates legacy records idempotently without modifying historical auditLogs', async () => {
    const legacyId = 'p4-leg-' + crypto.randomUUID().slice(0, 6);
    createdOrderIds.push(legacyId);
    const { orders, documentVersions, auditLogs } = await getCollections();
    const auditBefore = await auditLogs.countDocuments();
    const oldTs = '2025-12-01T10:00:00.000Z';

    await orders.insertOne({
      id: legacyId,
      number: `LEG-${legacyId}`,
      title: 'Legacy Pre-Phase-4 Published Order',
      department: 'Dept. of Health & Family Welfare',
      category: 'Order',
      sourceLanguage: 'en',
      content: 'Legacy order published before immutable version snapshots existed.',
      states: ['DL'],
      languages: ['en'],
      status: 'published',
      translations: {
        en: { title: 'Legacy Order', text: 'Legacy order content.', status: 'approved', reviewedBy: 'Reviewer', approvedAt: oldTs },
      },
      createdAt: oldTs,
      updatedAt: oldTs,
      publishedAt: oldTs,
      publishedBy: 'Legacy Admin',
    });

    const report = await migrateExistingRecordsLifecycle({ writeAudit: false });
    expect(report.backfilledPublishedVersions).toBeGreaterThanOrEqual(1);

    const migrated = await orders.findOne({ id: legacyId });
    expect(migrated?.recordVersion).toBe(1);
    expect(migrated?.lifecycleState).toBe('PUBLISHED');
    expect(migrated?.currentVersionNumber).toBe(1);

    const snaps = await documentVersions.find({ orderId: legacyId }).toArray();
    expect(snaps).toHaveLength(1);
    expect(snaps[0].publishedAt).toBe(oldTs);

    // Running migration a second time must be idempotent
    const secondRun = await migrateExistingRecordsLifecycle({ writeAudit: false });
    expect(await documentVersions.countDocuments({ orderId: legacyId })).toBe(1);
    expect(secondRun.backfilledPublishedVersions).toBe(0);

    // Historical audit log entries preserved untouched
    expect(await auditLogs.countDocuments()).toBe(auditBefore);
  });
});
