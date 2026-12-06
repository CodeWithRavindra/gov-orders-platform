import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../src/app.js';

describe('OpenAPI 3.1 Docs, Request ID & Standard Error Envelope', () => {
  it('propagates incoming X-Request-Id or generates a UUID on every response', async () => {
    const customId = 'req-trace-123456';
    const res1 = await request(app).get('/api/v1/openapi.json').set('X-Request-Id', customId);
    expect(res1.status).toBe(200);
    expect(res1.headers['x-request-id']).toBe(customId);

    const res2 = await request(app).get('/api/v1/unknown-endpoint-xyz');
    expect(res2.status).toBe(404);
    expect(res2.headers['x-request-id']).toBeTruthy();
    expect(res2.body).toMatchObject({
      success: false,
      errorCode: 'ENDPOINT_NOT_FOUND',
      message: 'API endpoint not found.',
      requestId: res2.headers['x-request-id'],
    });
  });

  it('serves OpenAPI 3.1 specification and Swagger UI under /api/v1', async () => {
    const specRes = await request(app).get('/api/v1/openapi.json');
    expect(specRes.status).toBe(200);
    expect(specRes.body.openapi).toBe('3.1.0');
    expect(specRes.body.paths['/orders']).toBeTruthy();
    expect(specRes.body.paths['/documents/upload']).toBeTruthy();

    const docsRes = await request(app).get('/api/v1/docs/');
    expect(docsRes.status).toBe(200);
    expect(docsRes.text).toContain('swagger-ui');

    const legacyDocsRedirect = await request(app).get('/api/docs');
    expect(legacyDocsRedirect.status).toBe(302);
    expect(legacyDocsRedirect.headers.location).toBe('/api/v1/docs');
  });

  it('returns standard 401 error envelope for unauthenticated protected calls', async () => {
    const res = await request(app).get('/api/v1/orders');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({
      success: false,
      errorCode: 'UNAUTHORIZED',
      requestId: res.headers['x-request-id'],
    });
    expect(typeof res.body.message).toBe('string');
  });
});
