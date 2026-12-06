import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { getCollections } from '../src/models/collections.js';

describe('Orders API: Validation, Pagination, Sorting & Workflow Compatibility', () => {
  let adminCookie = '';
  let officialCookie = '';
  let reviewerCookie = '';
  let reviewerId = '';
  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    const a = await request(app).post('/api/auth').send({ email: 'admin@gov.in', password: 'admin123' });
    adminCookie = a.headers['set-cookie'][0].split(';')[0];

    const o = await request(app).post('/api/auth').send({ email: 'official@gov.in', password: 'official123' });
    officialCookie = o.headers['set-cookie'][0].split(';')[0];

    const r = await request(app).post('/api/auth').send({ email: 'reviewer@gov.in', password: 'reviewer123' });
    reviewerCookie = r.headers['set-cookie'][0].split(';')[0];
    reviewerId = r.body.user.id;
  });

  afterAll(async () => {
    if (createdOrderIds.length) {
      const { orders, translationJobs, translationMemory } = await getCollections();
      await orders.deleteMany({ id: { $in: createdOrderIds } });
      await translationJobs.deleteMany({ orderId: { $in: createdOrderIds } });
      await translationMemory.deleteMany({ orderId: { $in: createdOrderIds } });
    }
  });

  it('rejects invalid order creation & unsafe language injection via Zod', async () => {
    const res1 = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', officialCookie)
      .send({ title: '', number: '', department: '', content: '', states: [], languages: [] });
    expect(res1.status).toBe(400);
    expect(res1.body.errorCode).toBe('VALIDATION_ERROR');

    const badLang = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', officialCookie)
      .send({
        title: 'Test Order',
        number: 'VITEST-BAD-LANG',
        department: 'Dept. of Health & Family Welfare',
        content: 'Body text',
        states: ['DL'],
        languages: ['hi.$set'],
      });
    expect(badLang.status).toBe(400);
    expect(badLang.body.errorCode).toBe('VALIDATION_ERROR');
  });

  it('supports pagination, filtering, sorting on /api/v1/orders and preserves array on legacy /api/orders', async () => {
    // Create 2 draft orders so pagination has deterministic data
    for (const num of ['VITEST-P1-A', 'VITEST-P1-B']) {
      const cr = await request(app)
        .post('/api/v1/orders')
        .set('Cookie', adminCookie)
        .send({
          title: `Pagination Order ${num}`,
          number: num,
          department: 'Dept. of Health & Family Welfare',
          category: 'Circular',
          content: 'Official body paragraph for pagination test.',
          states: ['DL'],
          languages: ['hi'],
          assignedReviewerId: reviewerId,
          saveAsDraft: true,
        });
      expect(cr.status).toBe(200);
      expect(cr.body.success).toBe(true);
      createdOrderIds.push(cr.body.data.id);
    }

    const v1Page = await request(app)
      .get('/api/v1/orders?page=1&limit=1&q=VITEST-P1&sortBy=number&sortDir=asc')
      .set('Cookie', adminCookie);
    expect(v1Page.status).toBe(200);
    expect(v1Page.body.success).toBe(true);
    expect(Array.isArray(v1Page.body.data)).toBe(true);
    expect(v1Page.body.data.length).toBe(1);
    expect(v1Page.body.data[0].number).toBe('VITEST-P1-A');
    expect(v1Page.body.meta).toMatchObject({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });

    const invalidQuery = await request(app)
      .get('/api/v1/orders?page=-5&sortBy=drop_table')
      .set('Cookie', adminCookie);
    expect(invalidQuery.status).toBe(400);
    expect(invalidQuery.body.errorCode).toBe('VALIDATION_ERROR');

    // Backward-compatible legacy array shape
    const legacyList = await request(app).get('/api/orders?q=VITEST-P1').set('Cookie', adminCookie);
    expect(legacyList.status).toBe(200);
    expect(Array.isArray(legacyList.body)).toBe(true);
    expect(legacyList.body.length).toBe(2);
  });

  it('preserves review, approval, COI enforcement, publishing & archiving workflows', async () => {
    const id = createdOrderIds[0];

    const sub = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Cookie', officialCookie)
      .send({ action: 'submit_draft' });
    expect(sub.status).toBe(202);

    const edit = await request(app)
      .patch(`/api/orders/${id}`)
      .set('Cookie', officialCookie)
      .send({ action: 'edit', lang: 'hi', title: 'परीक्षण आदेश', text: 'आधिकारिक पाठ।' });
    expect(edit.status).toBe(200);

    // COI: official cannot approve
    const revAttempt = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Cookie', officialCookie)
      .send({ action: 'approve', lang: 'hi' });
    expect(revAttempt.status).toBe(403);

    const approve = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Cookie', reviewerCookie)
      .send({ action: 'approve', lang: 'hi' });
    expect(approve.status).toBe(200);

    const publish = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'publish' });
    expect(publish.status).toBe(200);
    expect(publish.body.data.status).toBe('published');

    const v1Public = await request(app).get('/api/v1/public?page=1&limit=5&q=VITEST-P1-A');
    expect(v1Public.status).toBe(200);
    expect(v1Public.body.success).toBe(true);
    expect(v1Public.body.data.length).toBe(1);

    const archive = await request(app)
      .patch(`/api/v1/orders/${id}`)
      .set('Cookie', adminCookie)
      .send({ action: 'archive' });
    expect(archive.status).toBe(200);
    expect(archive.body.data.status).toBe('archived');
  });
});
