import crypto from 'crypto';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { getGridFSBucket } from '../src/config/db.js';
import { getCollections } from '../src/models/collections.js';
import { DEFAULT_BULLMQ_JOB_OPTIONS, QUEUE_NAMES } from '../src/queues/constants.js';
import {
  handleDocumentProcessingJob,
  handleEmbeddingJob,
  handleNotificationsJob,
  handleTranslationQueueJob,
  markJobFinalFailure,
  recordJobFailureAttempt,
} from '../src/queues/jobHandlers.js';
import {
  cancelJobById,
  enqueueDocumentProcessingJob,
  enqueueEmbeddingQueueJob,
  enqueueNotificationsQueueJob,
  enqueueTranslationQueueJob,
  retryJobById,
} from '../src/queues/queueManager.js';
import { saveOriginalToGridFS } from '../src/services/gridfsService.js';

describe('Redis & BullMQ Queue Architecture, Idempotency, Retries & RBAC', () => {
  let adminCookie = '';
  let officialCookie = '';
  let citizenCookie = '';
  let reviewerCookie = '';
  let reviewerId = '';
  const createdOrderIds: string[] = [];
  const gridfsIds: string[] = [];

  beforeAll(async () => {
    const a = await request(app).post('/api/auth').send({ email: 'admin@gov.in', password: 'admin123' });
    adminCookie = a.headers['set-cookie'][0].split(';')[0];

    const o = await request(app).post('/api/auth').send({ email: 'official@gov.in', password: 'official123' });
    officialCookie = o.headers['set-cookie'][0].split(';')[0];

    const r = await request(app).post('/api/auth').send({ email: 'reviewer@gov.in', password: 'reviewer123' });
    reviewerCookie = r.headers['set-cookie'][0].split(';')[0];
    reviewerId = r.body.user.id;

    const c = await request(app).post('/api/auth').send({ email: 'citizen@gov.in', password: 'citizen123' });
    citizenCookie = c.headers['set-cookie'][0].split(';')[0];
  });

  afterAll(async () => {
    if (createdOrderIds.length) {
      const { orders, jobs, translationJobs, documentChunks, notifications } = await getCollections();
      await orders.deleteMany({ id: { $in: createdOrderIds } });
      await jobs.deleteMany({ orderId: { $in: createdOrderIds } });
      await translationJobs.deleteMany({ orderId: { $in: createdOrderIds } });
      await documentChunks.deleteMany({ orderId: { $in: createdOrderIds } });
      await notifications.deleteMany({ orderId: { $in: createdOrderIds } });
    }
    if (gridfsIds.length) {
      const bucket = await getGridFSBucket();
      for (const gid of gridfsIds) {
        try {
          await bucket.delete(new ObjectId(gid));
        } catch {}
      }
    }
  });

  it('configures BullMQ retry exponential backoff & attempt limits', () => {
    expect(DEFAULT_BULLMQ_JOB_OPTIONS.attempts).toBe(3);
    expect(DEFAULT_BULLMQ_JOB_OPTIONS.backoff).toEqual({ type: 'exponential', delay: 2000 });
    expect(Object.values(QUEUE_NAMES)).toEqual([
      'document-processing',
      'translation',
      'embedding',
      'notifications',
    ]);
  });

  it('executes successful async upload -> document-processing -> embedding -> notifications without auto-publishing', async () => {
    const content = `Official BullMQ test order ${Date.now()}.\n\nSecond paragraph for chunk indexing.`;
    const up = await request(app)
      .post('/api/v1/documents/upload')
      .set('Cookie', officialCookie)
      .field('number', 'VITEST-Q-01')
      .field('title', 'BullMQ Async Pipeline Order')
      .field('states', JSON.stringify(['DL']))
      .field('languages', JSON.stringify(['en']))
      .field('autoTranslate', 'true')
      .field('asyncProcessing', 'true')
      .attach('file', Buffer.from(content, 'utf8'), {
        filename: 'queue-test.txt',
        contentType: 'text/plain',
      });

    expect(up.status).toBe(202);
    expect(up.body.success).toBe(true);
    const order = up.body.data;
    createdOrderIds.push(order.id);
    if (order.file?.gridfsId) gridfsIds.push(order.file.gridfsId);
    expect(order.jobId).toBeTruthy();

    // Poll until async inline/worker completes
    let prog = null;
    for (let i = 0; i < 30; i++) {
      const pRes = await request(app)
        .get(`/api/v1/jobs/${order.jobId}/progress`)
        .set('Cookie', officialCookie);
      expect(pRes.status).toBe(200);
      prog = pRes.body.data;
      if (prog.status === 'completed' || prog.status === 'failed') break;
      await new Promise((res) => setTimeout(res, 100));
    }

    expect(prog?.status).toBe('completed');
    expect(prog?.processingStatus).toBe('processed');
    // Must NEVER auto-publish just because jobs succeeded
    expect(prog?.orderStatus).not.toBe('published');
  });

  it('handles duplicate job prevention, idempotent re-execution & stale version safety (worker restart simulation)', async () => {
    const orderId = 'q-idem-' + crypto.randomUUID().slice(0, 6);
    createdOrderIds.push(orderId);
    const stored = await saveOriginalToGridFS(Buffer.from('First paragraph.\n\nSecond paragraph.', 'utf8'), {
      originalName: 'idem.txt',
      ext: 'txt',
      mimeType: 'text/plain',
      sha256: crypto.createHash('sha256').update(orderId).digest('hex'),
      uploadedById: 'u0',
    });
    gridfsIds.push(stored.gridfsId);

    const { orders } = await getCollections();
    await orders.insertOne({
      id: orderId,
      number: 'VITEST-IDEM-01',
      title: 'Idempotent Worker Test',
      department: 'Dept. of Health & Family Welfare',
      category: 'Order',
      content: '',
      sourceLanguage: 'en',
      requestedSourceLanguage: 'en',
      states: ['DL'],
      languages: ['en'],
      status: 'processing',
      processingStatus: 'queued',
      processingVersion: 1,
      file: {
        originalName: 'idem.txt',
        storedName: stored.storedName,
        gridfsId: stored.gridfsId,
        bucket: stored.bucket,
        ext: 'txt',
      },
      translations: {},
      createdBy: 'System',
      createdById: 'u0',
      assignedReviewerId: reviewerId,
      createdAt: new Date().toISOString(),
    });

    // Duplicate enqueue with identical version returns same active job
    const j1 = await enqueueDocumentProcessingJob({ orderId, processingVersion: 1 });
    const j2 = await enqueueDocumentProcessingJob({ orderId, processingVersion: 1 });
    expect(j2.id).toBe(j1.id);

    // Execute worker handler twice (simulates duplicate BullMQ delivery / restart)
    const run1 = await handleDocumentProcessingJob({ jobId: j1.id, orderId, processingVersion: 1, autoTranslate: false });
    expect(run1.ok).toBe(true);
    const run2 = await handleDocumentProcessingJob({ jobId: j1.id, orderId, processingVersion: 1, autoTranslate: false });
    expect(run2.idempotent).toBe(true);

    // Concurrent embedding & notifications deliveries produce no duplicate chunks/notifications
    const embJob = await enqueueEmbeddingQueueJob({ orderId, processingVersion: 1 });
    const ntfJob = await enqueueNotificationsQueueJob({
      orderId,
      processingVersion: 1,
      notificationType: 'reviewer_pending',
      message: 'Concurrent delivery check',
    });

    await Promise.all([
      handleEmbeddingJob({ jobId: embJob!.id, orderId, processingVersion: 1 }),
      handleEmbeddingJob({ jobId: embJob!.id, orderId, processingVersion: 1 }),
      handleNotificationsJob({
        jobId: ntfJob!.id,
        orderId,
        processingVersion: 1,
        notificationType: 'reviewer_pending',
        message: 'Concurrent delivery check',
      }),
      handleNotificationsJob({
        jobId: ntfJob!.id,
        orderId,
        processingVersion: 1,
        notificationType: 'reviewer_pending',
        message: 'Concurrent delivery check',
      }),
    ]);

    const { documentChunks, notifications } = await getCollections();
    const chunksCount = await documentChunks.countDocuments({ orderId });
    const notifsCount = await notifications.countDocuments({ orderId });
    expect(chunksCount).toBe(2);
    expect(notifsCount).toBe(1);

    // Stale version guard skips safely
    await orders.updateOne({ id: orderId }, { $set: { processingVersion: 2 } });
    const stale = await handleDocumentProcessingJob({ jobId: j1.id, orderId, processingVersion: 1, autoTranslate: false });
    expect(stale.skipped).toBe(true);
    expect(stale.reason).toBe('stale_version');
  });

  it('protects already-approved human translations during retries & concurrent translation delivery', async () => {
    const orderId = 'q-appr-' + crypto.randomUUID().slice(0, 6);
    createdOrderIds.push(orderId);
    const { orders } = await getCollections();
    await orders.insertOne({
      id: orderId,
      number: 'VITEST-APPR-PROTECT',
      title: 'Approved Translation Protection Test',
      department: 'Dept. of Health & Family Welfare',
      category: 'Order',
      content: 'Protected official circular content.',
      sourceLanguage: 'en',
      states: ['DL'],
      languages: ['en', 'hi'],
      status: 'review',
      processingStatus: 'processed',
      processingVersion: 1,
      translations: {
        hi: {
          title: 'अनुमोदित मानव अनुवाद',
          text: 'इसे कभी नहीं बदला जाना चाहिए।',
          status: 'approved',
          reviewedBy: 'Rahul Verma',
          approvedAt: new Date().toISOString(),
        },
        en: {
          title: '',
          text: '',
          status: 'failed',
          error: 'Simulated failure',
        },
      },
      createdBy: 'Admin',
      createdById: 'u0',
      assignedReviewerId: reviewerId,
      createdAt: new Date().toISOString(),
    });

    const job = await enqueueTranslationQueueJob({
      orderId,
      processingVersion: 1,
      targetLanguages: ['hi', 'en'],
      onlyFailed: false,
    });

    await handleTranslationQueueJob({
      jobId: job.id,
      legacyTranslationJobId: job.id,
      orderId,
      processingVersion: 1,
      targetLanguages: ['hi', 'en'],
      onlyFailed: false,
    });

    const freshOrder = await orders.findOne({ id: orderId });
    expect(freshOrder?.translations?.hi?.status).toBe('approved');
    expect(freshOrder?.translations?.hi?.text).toBe('इसे कभी नहीं बदला जाना चाहिए।');
    expect(freshOrder?.status).not.toBe('published');
  });

  it('records failed job history, supports manual retry & cancellation, and enforces RBAC on job endpoints', async () => {
    const orderId = 'q-fail-' + crypto.randomUUID().slice(0, 6);
    createdOrderIds.push(orderId);
    const { orders, jobs } = await getCollections();

    await orders.insertOne({
      id: orderId,
      number: 'VITEST-FAIL-01',
      title: 'Failure Retry Cancel Order',
      department: 'Ministry of Personnel & Public Grievances',
      category: 'Circular',
      content: 'Test body text',
      sourceLanguage: 'en',
      states: ['DL'],
      languages: ['en'],
      status: 'extraction_failed',
      processingStatus: 'failed',
      processingVersion: 1,
      file: { originalName: 'missing.pdf', ext: 'pdf', storedName: 'nonexistent.pdf' },
      translations: {},
      createdBy: 'Dr. Meera Nair',
      createdById: 'u0',
      createdAt: new Date().toISOString(),
    });

    const failedJobId = 'proc-fail-01';
    await jobs.insertOne({
      id: failedJobId,
      queue: QUEUE_NAMES.DOCUMENT_PROCESSING,
      orderId,
      orderNumber: 'VITEST-FAIL-01',
      processingVersion: 1,
      status: 'failed',
      stage: 'failed',
      progress: { percent: 20, stepLabel: 'Extraction failed' },
      attemptsMade: 3,
      maxAttempts: 3,
      error: 'Simulated GridFS read failure',
      failureHistory: [{ attempt: 1, error: 'Simulated GridFS read failure', at: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await recordJobFailureAttempt(failedJobId, 'Attempt 2 failed', 2);
    await markJobFinalFailure(failedJobId, 'Simulated GridFS read failure', 3);

    // Unauthorized checks: unauthenticated -> 401, Citizen -> 403, other-dept official -> 403
    expect((await request(app).get(`/api/v1/jobs/${failedJobId}`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/jobs/${failedJobId}`).set('Cookie', citizenCookie)).status).toBe(403);
    expect((await request(app).get(`/api/v1/jobs/${failedJobId}/progress`).set('Cookie', officialCookie)).status).toBe(403);
    expect((await request(app).get(`/api/v1/jobs?orderId=${orderId}`).set('Cookie', officialCookie)).status).toBe(403);

    // Admin inspects failed job, retries it, then cancels queued job if still queued
    const statusRes = await request(app).get(`/api/v1/jobs/${failedJobId}`).set('Cookie', adminCookie);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.job.failureHistory.length).toBeGreaterThanOrEqual(2);

    const retryRes = await request(app).post(`/api/v1/jobs/${failedJobId}/retry`).set('Cookie', adminCookie);
    expect(retryRes.status).toBe(202);
    const retriedId = retryRes.body.data.job.id;

    // Create a queued job specifically to verify cancellation
    const queuedId = 'emb-cancel-01';
    await jobs.insertOne({
      id: queuedId,
      queue: QUEUE_NAMES.EMBEDDING,
      orderId,
      orderNumber: 'VITEST-FAIL-01',
      processingVersion: 2,
      status: 'queued',
      stage: 'embedding',
      progress: { percent: 0, stepLabel: 'Queued' },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const cancelRes = await request(app).post(`/api/v1/jobs/${queuedId}/cancel`).set('Cookie', adminCookie);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.job.status).toBe('cancelled');

    // Also test direct retryJobById & cancelJobById edge guards
    const dupCancel = await cancelJobById(queuedId, { id: 'u0', name: 'Admin', email: 'admin@gov.in', role: 'SUPER_ADMIN' });
    expect(dupCancel.status).toBe(400);

    const revRetryDenied = await retryJobById(retriedId, { id: 'u-bad', name: 'Rev', email: 'r@gov.in', role: 'GOVERNMENT_OFFICIAL' });
    expect([400, 403]).toContain(revRetryDenied.status);
  });
});
