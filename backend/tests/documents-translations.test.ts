import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { getCollections } from '../src/models/collections.js';
import { getGridFSBucket } from '../src/config/db.js';
import { ObjectId } from 'mongodb';

describe('Documents Upload, GridFS & Translations APIs', () => {
  let officialCookie = '';
  let adminCookie = '';
  const createdIds: string[] = [];
  const gridfsIds: string[] = [];

  beforeAll(async () => {
    const o = await request(app).post('/api/auth').send({ email: 'official@gov.in', password: 'official123' });
    officialCookie = o.headers['set-cookie'][0].split(';')[0];

    const a = await request(app).post('/api/auth').send({ email: 'admin@gov.in', password: 'admin123' });
    adminCookie = a.headers['set-cookie'][0].split(';')[0];
  });

  afterAll(async () => {
    if (createdIds.length) {
      const { orders, translationJobs } = await getCollections();
      await orders.deleteMany({ id: { $in: createdIds } });
      await translationJobs.deleteMany({ orderId: { $in: createdIds } });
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

  it('validates SHA-256 duplicate check payload with Zod', async () => {
    const bad = await request(app)
      .post('/api/v1/documents/check-duplicate')
      .set('Cookie', officialCookie)
      .send({ sha256: 'invalid-short-hash' });
    expect(bad.status).toBe(400);
    expect(bad.body.errorCode).toBe('VALIDATION_ERROR');
  });

  it('uploads TXT document to GridFS via /api/v1/documents/upload, extracts text & queries translation jobs', async () => {
    const uniqueText = `Government circular upload verification payload ${Date.now()}.`;
    const up = await request(app)
      .post('/api/v1/documents/upload')
      .set('Cookie', officialCookie)
      .field('number', 'VITEST-DOC-01')
      .field('title', 'Vitest Uploaded Document')
      .field('states', JSON.stringify(['DL']))
      .field('languages', JSON.stringify(['hi']))
      .field('autoTranslate', 'false')
      .attach('file', Buffer.from(uniqueText, 'utf8'), {
        filename: 'vitest-order.txt',
        contentType: 'text/plain',
      });

    expect(up.status).toBe(201);
    expect(up.body.success).toBe(true);
    const order = up.body.data;
    createdIds.push(order.id);
    if (order.file?.gridfsId) gridfsIds.push(order.file.gridfsId);

    expect(order.processingStatus).toBe('processed');
    expect(order.content).toContain('Government circular upload verification payload');

    const fileRes = await request(app)
      .get(`/api/v1/documents/${order.id}/file?disposition=attachment`)
      .set('Cookie', officialCookie);
    expect(fileRes.status).toBe(200);
    expect(fileRes.text).toContain('Government circular upload verification payload');

    const jobCreate = await request(app)
      .post('/api/v1/translations/jobs')
      .set('Cookie', adminCookie)
      .send({ orderId: order.id, languages: ['hi'] });
    expect(jobCreate.status).toBe(202);
    expect(jobCreate.body.success).toBe(true);
    expect(jobCreate.body.data.job.orderId).toBe(order.id);

    const jobList = await request(app)
      .get(`/api/v1/translations/jobs?orderId=${order.id}`)
      .set('Cookie', adminCookie);
    expect(jobList.status).toBe(200);
    expect(Array.isArray(jobList.body.data.jobs)).toBe(true);

    const tmRes = await request(app)
      .get('/api/v1/translation-memory')
      .set('Cookie', adminCookie);
    expect(tmRes.status).toBe(200);
    expect(tmRes.body.success).toBe(true);
  });

  it('rejects invalid file extensions or fake binary payloads', async () => {
    const badFile = await request(app)
      .post('/api/v1/documents/upload')
      .set('Cookie', officialCookie)
      .field('number', 'VITEST-BAD-DOC')
      .field('title', 'Invalid EXE')
      .field('states', 'DL')
      .field('languages', 'hi')
      .attach('file', Buffer.from('MZ\x90\x00binary'), {
        filename: 'malware.exe',
        contentType: 'application/octet-stream',
      });

    expect(badFile.status).toBe(400);
    expect(badFile.body.success).toBe(false);
  });
});
