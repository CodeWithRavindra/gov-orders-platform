import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../src/app.js';

describe('Authentication, Zod Validation & Role Permissions', () => {
  it('rejects invalid credential payloads with Zod 400 VALIDATION_ERROR', async () => {
    const badEmail = await request(app)
      .post('/api/v1/auth')
      .send({ email: 'not-an-email', password: '123' });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body).toMatchObject({
      success: false,
      errorCode: 'VALIDATION_ERROR',
    });
    expect(Array.isArray(badEmail.body.details)).toBe(true);

    const emptyPass = await request(app)
      .post('/api/auth')
      .send({ email: 'admin@gov.in', password: '' });
    expect(emptyPass.status).toBe(400);
    expect(emptyPass.body.errorCode).toBe('VALIDATION_ERROR');
  });

  it('authenticates via /api/v1/auth and /api/auth preserving session cookies and RBAC', async () => {
    const adminLogin = await request(app)
      .post('/api/v1/auth')
      .send({ email: 'admin@gov.in', password: 'admin123' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.success).toBe(true);
    expect(adminLogin.body.data.user.role).toBe('SUPER_ADMIN');
    const adminCookie = adminLogin.headers['set-cookie'][0].split(';')[0];

    const sessionInfo = await request(app).get('/api/v1/auth').set('Cookie', adminCookie);
    expect(sessionInfo.status).toBe(200);
    expect(sessionInfo.body.data.user.email).toBe('admin@gov.in');

    // Citizen RBAC isolation
    const citizenLogin = await request(app)
      .post('/api/auth')
      .send({ email: 'citizen@gov.in', password: 'citizen123' });
    expect(citizenLogin.status).toBe(200);
    const citizenCookie = citizenLogin.headers['set-cookie'][0].split(';')[0];

    const citizenAdminAttempt = await request(app).get('/api/v1/orders').set('Cookie', citizenCookie);
    expect(citizenAdminAttempt.status).toBe(403);
    expect(citizenAdminAttempt.body.success).toBe(false);

    const citizenUsersAttempt = await request(app).get('/api/v1/admin/users').set('Cookie', citizenCookie);
    expect(citizenUsersAttempt.status).toBe(403);
    expect(citizenUsersAttempt.body.errorCode).toBe('FORBIDDEN');

    // Official cannot access admin governance users
    const officialLogin = await request(app)
      .post('/api/auth')
      .send({ email: 'official@gov.in', password: 'official123' });
    const officialCookie = officialLogin.headers['set-cookie'][0].split(';')[0];
    const officialUsers = await request(app).get('/api/v1/admin/users').set('Cookie', officialCookie);
    expect(officialUsers.status).toBe(403);

    // Clean logout revokes session
    const logoutRes = await request(app).delete('/api/v1/auth').set('Cookie', citizenCookie);
    expect(logoutRes.status).toBe(200);
    const afterLogout = await request(app).get('/api/v1/citizen/preferences').set('Cookie', citizenCookie);
    expect(afterLogout.status).toBe(401);
  });
});
