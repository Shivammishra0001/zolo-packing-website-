import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import request from 'supertest';
import type { Role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { addAddress, createApp, resetDatabase, seedCatalogue, signUp } from './helpers.js';

describe('Roles, business accounts, quotes and admin (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixture: Awaited<ReturnType<typeof seedCatalogue>>;
  const http = () => request(app.getHttpServer());
  let staffCount = 0;

  /** Staff can't self-register, so tests create them directly and sign in through the admin client. */
  async function staff(role: Role) {
    staffCount++;
    const email = `staff${staffCount}.${role.toLowerCase()}@example.test`;
    const password = 'staff passphrase 123';
    await prisma.user.create({
      data: { email, name: `${role} ${staffCount}`, role, passwordHash: await app.get(PasswordHasher).hash(password) },
    });
    const res = await http()
      .post('/api/v1/auth/login')
      .set('x-client', 'admin')
      .send({ identifier: email, password })
      .expect(200);
    return {
      id: res.body.user.id as string,
      auth: `Bearer ${res.body.accessToken}`,
      cookies: res.headers['set-cookie'],
    };
  }

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    fixture = await seedCatalogue(prisma);
  });
  afterAll(() => app.close());

  describe('sign-in by role', () => {
    it('keeps customers out of the admin portal and admin routes', async () => {
      const buyer = await signUp(app, 'Ravi');
      const portal = await http()
        .post('/api/v1/auth/login')
        .set('x-client', 'admin')
        .send({ identifier: buyer.email, password: 'correct horse battery' })
        .expect(403);
      expect(portal.body.error.code).toBe('STAFF_ONLY');
      await http().get('/api/v1/admin/dashboard').set('authorization', buyer.auth).expect(403);
      await http().get('/api/v1/admin/orders').set('authorization', buyer.auth).expect(403);
      await http()
        .post('/api/v1/auth/register')
        .set('x-client', 'admin')
        .send({ name: 'X', email: 'x@example.test', password: '12345678' })
        .expect(403);
    });

    it('gives staff their own cookie and their role permissions on /auth/me', async () => {
      const catalog = await staff('CATALOG_MANAGER');
      expect(String(catalog.cookies)).toContain('zp_admin_rt=');
      expect(String(catalog.cookies)).not.toContain('zp_rt=');
      const me = await http().get('/api/v1/auth/me').set('authorization', catalog.auth).expect(200);
      expect(me.body).toMatchObject({ isStaff: true, organisation: null });
      expect(me.body.permissions).toEqual(['dashboard.view', 'catalogue.manage']);
    });

    it('enforces each staff role on the server', async () => {
      const support = await staff('SUPPORT');
      const catalog = await staff('CATALOG_MANAGER');
      await http().get('/api/v1/admin/orders').set('authorization', support.auth).expect(200);
      await http().get('/api/v1/admin/products').set('authorization', support.auth).expect(403);
      await http().get('/api/v1/admin/staff').set('authorization', support.auth).expect(403);
      await http().get('/api/v1/admin/products').set('authorization', catalog.auth).expect(200);
      await http().get('/api/v1/admin/orders').set('authorization', catalog.auth).expect(403);

      // The dashboard only carries the sections a role may see.
      const dash = await http().get('/api/v1/admin/dashboard').set('authorization', catalog.auth).expect(200);
      expect(dash.body.sales30d).toBeUndefined();
      expect(dash.body.lowStock).toBeDefined();
      const supportDash = await http().get('/api/v1/admin/dashboard').set('authorization', support.auth).expect(200);
      expect(supportDash.body.sales30d).toBeDefined();
    });
  });

  describe('business accounts', () => {
    it('creates the company with a checked GSTIN and links it on /auth/me', async () => {
      const res = await http()
        .post('/api/v1/auth/register')
        .send({
          name: 'Meera',
          email: 'meera@acme.example',
          password: 'correct horse battery',
          accountType: 'BUSINESS',
          business: { companyName: 'Acme Foods', gstin: '27aapfu0939f1zv' },
        })
        .expect(201);
      expect(res.body.user.accountType).toBe('BUSINESS');
      const me = await http().get('/api/v1/auth/me').set('authorization', `Bearer ${res.body.accessToken}`).expect(200);
      expect(me.body.organisation).toMatchObject({
        name: 'Acme Foods',
        gstin: '27AAPFU0939F1ZV',
        stateCode: 'MH',
        memberRole: 'OWNER',
      });
      expect(me.body.permissions).toEqual([]);
    });

    it('rejects a GSTIN with a wrong check character, and a business without a company', async () => {
      const bad = await http()
        .post('/api/v1/auth/register')
        .send({
          name: 'A',
          email: 'a@x.example',
          password: 'correct horse battery',
          accountType: 'BUSINESS',
          business: { companyName: 'A Co', gstin: '27AAPFU0939F1ZW' },
        })
        .expect(400);
      expect(JSON.stringify(bad.body)).toContain('GSTIN');
      await http()
        .post('/api/v1/auth/register')
        .send({ name: 'B', email: 'b@x.example', password: 'correct horse battery', accountType: 'BUSINESS' })
        .expect(400);
    });
  });

  describe('quote requests (RFQ)', () => {
    it('runs request → quote v1 → quote v2 → accept → order at quoted prices, once', async () => {
      const buyer = await signUp(app, 'Kiran');
      const addressId = await addAddress(app, buyer.auth, { stateCode: 'MH', pincode: '400001', city: 'Mumbai' });
      const manager = await staff('ORDER_MANAGER');
      const support = await staff('SUPPORT');

      const rfq = (
        await http()
          .post('/api/v1/rfqs')
          .set('authorization', buyer.auth)
          .send({
            title: 'Boxes for launch',
            pincode: '400001',
            lines: [{ description: 'Small kraft box, plain', quantity: 60, skuId: fixture.small.id }],
          })
          .expect(201)
      ).body;
      expect(rfq).toMatchObject({ status: 'SUBMITTED', currentQuote: null });

      // Another customer can't see it; support can see but not quote.
      const other = await signUp(app, 'Other');
      await http().get(`/api/v1/rfqs/${rfq.id}`).set('authorization', other.auth).expect(404);
      await http().get(`/api/v1/admin/rfqs/${rfq.id}`).set('authorization', support.auth).expect(200);
      const validUntil = new Date(Date.now() + 7 * 86_400_000).toISOString();
      const quote = (lines: object[], shippingMinor = 5000) =>
        http().post(`/api/v1/admin/rfqs/${rfq.id}/quotes`).send({ lines, shippingMinor, validUntil });
      await quote([{ skuId: fixture.small.id, quantity: 60, unitPriceMinor: 800 }])
        .set('authorization', support.auth)
        .expect(403);

      // 60 units is below the catalogue MOQ (100) — a negotiated quote may go under it.
      const v1 = (
        await quote([{ skuId: fixture.small.id, quantity: 60, unitPriceMinor: 800 }])
          .set('authorization', manager.auth)
          .expect(201)
      ).body;
      expect(v1.currentQuote).toMatchObject({ version: 1, subtotalMinor: 48_000, gstMinor: 8640, totalMinor: 61_640 });
      const v2 = (
        await quote([{ skuId: fixture.small.id, quantity: 60, unitPriceMinor: 750 }], 0)
          .set('authorization', manager.auth)
          .expect(201)
      ).body;
      expect(v2.currentQuote.version).toBe(2);
      expect(v2.previousQuotes).toHaveLength(1);

      // The superseded version can't be accepted.
      const stale = await http()
        .post(`/api/v1/rfqs/${rfq.id}/accept`)
        .set('authorization', buyer.auth)
        .send({ quoteVersionId: v1.currentQuote.id, addressId })
        .expect(409);
      expect(stale.body.error.code).toBe('QUOTE_SUPERSEDED');

      const before = await prisma.stockLevel.findFirstOrThrow({ where: { skuId: fixture.small.id } });
      const accept = () =>
        http()
          .post(`/api/v1/rfqs/${rfq.id}/accept`)
          .set('authorization', buyer.auth)
          .send({ quoteVersionId: v2.currentQuote.id, addressId })
          .expect(200);
      const first = (await accept()).body;
      expect(first.rfq.status).toBe('ACCEPTED');
      expect(first.order).toMatchObject({
        status: 'PENDING_PAYMENT',
        subtotalMinor: 45_000,
        igstMinor: 8100,
        cgstMinor: 0,
        shippingMinor: 0,
        totalMinor: 53_100,
      });
      expect(first.order.items[0]).toMatchObject({ quantity: 60, unitPriceMinor: 750 });
      const again = (await accept()).body;
      expect(again.order.id).toBe(first.order.id);
      const after = await prisma.stockLevel.findFirstOrThrow({ where: { skuId: fixture.small.id } });
      expect(after.reserved - before.reserved).toBe(60);

      const audit = await http()
        .get(`/api/v1/admin/audit?entity=Rfq&entityId=${rfq.id}`)
        .set('authorization', (await staff('ADMIN')).auth)
        .expect(200);
      expect(audit.body.items.map((a: { action: string }) => a.action)).toEqual(['rfq.quote', 'rfq.quote']);
    });

    it('refuses expired quotes and a delivery PIN code the quote was not priced for', async () => {
      const buyer = await signUp(app, 'Leela');
      const mumbai = await addAddress(app, buyer.auth, { stateCode: 'MH', pincode: '400001', city: 'Mumbai' });
      const delhi = await addAddress(app, buyer.auth);
      const manager = await staff('ORDER_MANAGER');
      const rfq = (
        await http()
          .post('/api/v1/rfqs')
          .set('authorization', buyer.auth)
          .send({ title: 'Tape', pincode: '400001', lines: [{ description: 'Large box', quantity: 10 }] })
          .expect(201)
      ).body;
      const quoted = (
        await http()
          .post(`/api/v1/admin/rfqs/${rfq.id}/quotes`)
          .set('authorization', manager.auth)
          .send({
            lines: [{ skuId: fixture.scarce.id, quantity: 10, unitPriceMinor: 4500 }],
            shippingMinor: 0,
            validUntil: new Date(Date.now() + 86_400_000).toISOString(),
          })
          .expect(201)
      ).body;
      const wrongPin = await http()
        .post(`/api/v1/rfqs/${rfq.id}/accept`)
        .set('authorization', buyer.auth)
        .send({ quoteVersionId: quoted.currentQuote.id, addressId: delhi })
        .expect(422);
      expect(wrongPin.body.error.code).toBe('QUOTE_PINCODE_MISMATCH');

      await prisma.quoteVersion.update({
        where: { id: quoted.currentQuote.id },
        data: { validUntil: new Date(Date.now() - 1000) },
      });
      const expired = await http()
        .post(`/api/v1/rfqs/${rfq.id}/accept`)
        .set('authorization', buyer.auth)
        .send({ quoteVersionId: quoted.currentQuote.id, addressId: mumbai })
        .expect(409);
      expect(expired.body.error.code).toBe('QUOTE_EXPIRED');
    });
  });

  describe('admin actions', () => {
    it('moves an order through fulfilment step by step and audits it', async () => {
      const manager = await staff('ORDER_MANAGER');
      const buyer = await signUp(app, 'Dev');
      const addressId = await addAddress(app, buyer.auth);
      await http()
        .put(`/api/v1/cart/items/${fixture.scarce.id}`)
        .set('authorization', buyer.auth)
        .send({ quantity: 10 })
        .expect(200);
      const order = (
        await http()
          .post('/api/v1/checkout/orders')
          .set('authorization', buyer.auth)
          .set('idempotency-key', `adm-${Date.now()}-abcdef`)
          .send({ addressId })
          .expect(200)
      ).body;
      const move = (status: string) =>
        http().post(`/api/v1/admin/orders/${order.id}/status`).set('authorization', manager.auth).send({ status });

      expect((await move('PACKED').expect(409)).body.error.code).toBe('INVALID_TRANSITION'); // not paid yet
      await http()
        .post(`/api/v1/payments/sandbox/${order.paymentSession.providerRef}/simulate`)
        .set('authorization', buyer.auth)
        .send({ outcome: 'succeeded' })
        .expect(200);
      const packed = (await move('PACKED').expect(200)).body;
      expect(packed.allowedTransitions).toEqual(['SHIPPED', 'CANCELLED']);
      await move('DELIVERED').expect(409);
      await move('SHIPPED').expect(200);
      const delivered = (await move('DELIVERED').expect(200)).body;
      expect(delivered.events.map((e: { status: string }) => e.status)).toEqual([
        'PENDING_PAYMENT',
        'CONFIRMED',
        'PACKED',
        'SHIPPED',
        'DELIVERED',
      ]);
      expect(await prisma.auditLog.count({ where: { entityId: order.id, action: 'order.status' } })).toBe(3);
    });

    it('creates products and sizes, refuses to publish without a size, and never lets stock fall below reserved', async () => {
      const cat = await staff('CATALOG_MANAGER');
      const warehouse = fixture.warehouse.id;
      const created = (
        await http()
          .post('/api/v1/admin/products')
          .set('authorization', cat.auth)
          .send({ name: 'Bubble Mailer', images: ['/images/products/pouch.webp'] })
          .expect(201)
      ).body;
      expect(created).toMatchObject({ slug: 'bubble-mailer', status: 'DRAFT' });
      const noSku = await http()
        .patch(`/api/v1/admin/products/${created.id}`)
        .set('authorization', cat.auth)
        .send({ status: 'ACTIVE' })
        .expect(422);
      expect(noSku.body.error.code).toBe('NO_ACTIVE_SKU');
      await http()
        .post('/api/v1/admin/products')
        .set('authorization', cat.auth)
        .send({ name: 'Bad image', images: ['http://insecure.example/a.png'] })
        .expect(400);

      const withSku = (
        await http()
          .post(`/api/v1/admin/products/${created.id}/skus`)
          .set('authorization', cat.auth)
          .send({
            code: 'bm-a4',
            label: 'A4',
            moq: 50,
            basePriceMinor: 1500,
            tiers: [{ minQty: 500, unitPriceMinor: 1200 }],
          })
          .expect(201)
      ).body;
      expect(withSku.priceFromMinor).toBe(1200);
      const skuId = withSku.skus[0].id;
      expect(withSku.skus[0].code).toBe('BM-A4');
      await http()
        .patch(`/api/v1/admin/products/${created.id}`)
        .set('authorization', cat.auth)
        .send({ status: 'ACTIVE' })
        .expect(200);
      await http().get('/api/v1/products/bubble-mailer').expect(200);

      const stocked = (
        await http()
          .post(`/api/v1/admin/skus/${skuId}/stock`)
          .set('authorization', cat.auth)
          .send({ warehouseId: warehouse, delta: 100, reason: 'Opening stock' })
          .expect(201)
      ).body;
      expect(stocked.skus[0].stock[0]).toMatchObject({ onHand: 100, reserved: 0, available: 100 });
      await prisma.stockLevel.updateMany({ where: { skuId }, data: { reserved: 80 } });
      const tooMuch = await http()
        .post(`/api/v1/admin/skus/${skuId}/stock`)
        .set('authorization', cat.auth)
        .send({ warehouseId: warehouse, delta: -30, reason: 'Damaged' })
        .expect(409);
      expect(tooMuch.body.error.code).toBe('STOCK_BELOW_RESERVED');
      await http()
        .post(`/api/v1/admin/skus/${skuId}/stock`)
        .set('authorization', cat.auth)
        .send({ warehouseId: warehouse, delta: -20, reason: 'Damaged' })
        .expect(201);

      const repriced = (
        await http().patch(`/api/v1/admin/skus/${skuId}`).set('authorization', cat.auth).send({ tiers: [] }).expect(200)
      ).body;
      expect(repriced.priceFromMinor).toBe(1500);
      const lastSize = await http()
        .patch(`/api/v1/admin/skus/${skuId}`)
        .set('authorization', cat.auth)
        .send({ isActive: false })
        .expect(422);
      expect(lastSize.body.error.code).toBe('LAST_ACTIVE_SKU');
    });

    it('lets only admins manage staff, never themselves, and always keeps one admin', async () => {
      await prisma.user.updateMany({ where: { role: 'ADMIN' }, data: { isActive: false } });
      const admin = await staff('ADMIN');
      const support = await staff('SUPPORT');
      await http().post('/api/v1/admin/staff').set('authorization', support.auth).send({}).expect(403);
      const short = await http()
        .post('/api/v1/admin/staff')
        .set('authorization', admin.auth)
        .send({ name: 'New', email: 'new.staff@example.test', role: 'SUPPORT', password: 'short' })
        .expect(400);
      expect(JSON.stringify(short.body)).toContain('12 characters');
      const created = (
        await http()
          .post('/api/v1/admin/staff')
          .set('authorization', admin.auth)
          .send({ name: 'New', email: 'new.staff@example.test', role: 'SUPPORT', password: 'a long staff passphrase' })
          .expect(201)
      ).body;
      expect(created.role).toBe('SUPPORT');

      const self = await http()
        .patch(`/api/v1/admin/staff/${admin.id}`)
        .set('authorization', admin.auth)
        .send({ role: 'SUPPORT' })
        .expect(403);
      expect(self.body.error.code).toBe('CANNOT_CHANGE_SELF');

      // Turning access off ends that person's session at once.
      await http()
        .patch(`/api/v1/admin/staff/${support.id}`)
        .set('authorization', admin.auth)
        .send({ isActive: false })
        .expect(200);
      await http().get('/api/v1/admin/orders').set('authorization', support.auth).expect(401);

      // A second admin can turn the first one off; nobody can demote themselves.
      await http()
        .patch(`/api/v1/admin/staff/${created.id}`)
        .set('authorization', admin.auth)
        .send({ role: 'ADMIN' })
        .expect(200);
      const login = await http()
        .post('/api/v1/auth/login')
        .set('x-client', 'admin')
        .send({ identifier: 'new.staff@example.test', password: 'a long staff passphrase' })
        .expect(200);
      const second = `Bearer ${login.body.accessToken}`;
      await http()
        .patch(`/api/v1/admin/staff/${admin.id}`)
        .set('authorization', second)
        .send({ isActive: false })
        .expect(200);
      const last = await http()
        .patch(`/api/v1/admin/staff/${created.id}`)
        .set('authorization', second)
        .send({ role: 'SUPPORT' })
        .expect(403);
      expect(last.body.error.code).toBe('CANNOT_CHANGE_SELF');
    });
  });
});
