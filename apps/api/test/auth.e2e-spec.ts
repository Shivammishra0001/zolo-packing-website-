import type { INestApplication } from '@nestjs/common';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { AuthenticationStorage } from '@nestjs/authentication';
import request from 'supertest';
import { PrismaRefreshTokenStore } from '../src/auth/refresh-token.store.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createApp, resetDatabase, signUp } from './helpers.js';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
  });
  afterAll(() => app.close());

  it('registers, signs in by email or mobile, and returns the user', async () => {
    await http()
      .post('/api/v1/auth/register')
      .send({
        name: 'Ravi',
        phone: '+91 98765 43210',
        email: 'Ravi@Example.test',
        password: 'correct horse battery',
      })
      .expect(201);
    const byEmail = await http()
      .post('/api/v1/auth/login')
      .send({
        identifier: 'ravi@example.test',
        password: 'correct horse battery',
      })
      .expect(200);
    const byPhone = await http()
      .post('/api/v1/auth/login')
      .send({ identifier: '09876543210', password: 'correct horse battery' })
      .expect(200);
    expect(byPhone.body.user.id).toBe(byEmail.body.user.id);
    expect(byEmail.body.user).not.toHaveProperty('passwordHash');
    const me = await http()
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${byEmail.body.accessToken}`)
      .expect(200);
    expect(me.body.user.email).toBe('ravi@example.test');
  });

  it('answers a wrong password and an unknown account identically', async () => {
    const wrong = await http()
      .post('/api/v1/auth/login')
      .send({ identifier: 'ravi@example.test', password: 'nope' })
      .expect(401);
    const unknown = await http()
      .post('/api/v1/auth/login')
      .send({ identifier: 'nobody@example.test', password: 'nope' })
      .expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.error).toMatchObject({
      code: wrong.body.error.code,
      message: wrong.body.error.message,
    });
  });

  it('refuses a duplicate account with 409', async () => {
    const res = await http()
      .post('/api/v1/auth/register')
      .send({
        name: 'R',
        email: 'ravi@example.test',
        password: 'another password',
      })
      .expect(409);
    expect(res.body.error.code).toBe('ACCOUNT_EXISTS');
  });

  it('rotates refresh tokens and revokes the family when an old one is reused', async () => {
    const { refreshToken } = await signUp(app);
    const first = await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(200);
    await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(401); // reuse
    const after = await http().post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401);
    expect(after.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('keeps the web refresh token in an HttpOnly cookie, never in the body', async () => {
    const login = await http()
      .post('/api/v1/auth/login')
      .set('x-client', 'web')
      .send({
        identifier: 'ravi@example.test',
        password: 'correct horse battery',
      })
      .expect(200);
    expect(login.body.refreshToken).toBeUndefined();
    const setCookie = String(login.headers['set-cookie']);
    expect(setCookie).toMatch(/zp_rt=.+HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Strict/i);
    const cookie = setCookie.split(';')[0];

    const refreshed = await http()
      .post('/api/v1/auth/refresh')
      .set('x-client', 'web')
      .set('cookie', cookie)
      .expect(200);
    expect(refreshed.body.accessToken).toBeTruthy();
    expect(refreshed.body.refreshToken).toBeUndefined();
    // Without the opt-in header the cookie is ignored.
    await http()
      .post('/api/v1/auth/refresh')
      .set('cookie', String(refreshed.headers['set-cookie']).split(';')[0])
      .expect(401);
  });

  it('requires sign-in for protected routes', async () => {
    const res = await http().get('/api/v1/cart').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  describe('refresh token store contract', () => {
    for (const testCase of authenticationStoreContract(
      () => {
        // A fresh store instance on the shared database; ids are unique per case.
        const store = new PrismaRefreshTokenStore(app.get(PrismaService), new AuthenticationStorage());
        return { refreshTokens: store };
      },
      { contracts: ['refreshTokens'], concurrent: true },
    )) {
      it(testCase.name, () => testCase.run());
    }
  });
});
