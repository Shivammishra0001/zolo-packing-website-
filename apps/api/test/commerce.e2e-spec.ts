import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { signPayload } from '../src/payments/payment-provider.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { addAddress, createApp, resetDatabase, seedCatalogue, signUp } from './helpers.js';

const key = () => `test-${randomUUID()}`;

describe('Commerce (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixture: Awaited<ReturnType<typeof seedCatalogue>>;
  const http = () => request(app.getHttpServer());

  const stockOf = async (skuId: string) =>
    prisma.stockLevel.findFirstOrThrow({
      where: { skuId },
      select: { onHand: true, reserved: true },
    });

  const sendWebhook = (event: object, secret = 'test-only-webhook-secret') => {
    const raw = JSON.stringify(event);
    return http()
      .post('/api/v1/webhooks/payments/sandbox')
      .set('content-type', 'application/json')
      .set('x-zolo-signature', signPayload(secret, raw))
      .send(raw);
  };

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    fixture = await seedCatalogue(prisma);
  });
  afterAll(() => app.close());

  describe('catalogue', () => {
    it('lists only active products, with search, sort and a working cursor', async () => {
      const all = await http().get('/api/v1/products?limit=1').expect(200);
      expect(all.body.total).toBe(1);
      expect(all.body.items[0]).toMatchObject({
        slug: 'test-box',
        priceFromMinor: 900,
        moqFrom: 10,
        inStock: true,
      });
      expect(all.body.nextCursor).toBeNull();
      const none = await http().get('/api/v1/products?q=hidden').expect(200);
      expect(none.body.items).toHaveLength(0);
      const bySku = await http().get('/api/v1/products?q=TB-L').expect(200);
      expect(bySku.body.items).toHaveLength(1);
    });

    it('returns product detail with SKUs, tiers and free stock; drafts are 404', async () => {
      const res = await http().get('/api/v1/products/test-box').expect(200);
      expect(res.body.skus).toHaveLength(2);
      const small = res.body.skus.find((s: { code: string }) => s.code === 'TB-S');
      expect(small).toMatchObject({
        moq: 100,
        packSize: 50,
        available: 10_000,
        tiers: [{ minQty: 500, unitPriceMinor: 900 }],
      });
      await http().get('/api/v1/products/hidden-draft').expect(404);
    });
  });

  describe('cart', () => {
    it('enforces MOQ, pack size and stock on the server, and prices by tier', async () => {
      const { auth } = await signUp(app);
      const put = (skuId: string, quantity: number) =>
        http().put(`/api/v1/cart/items/${skuId}`).set('authorization', auth).send({ quantity });

      expect((await put(fixture.small.id, 50).expect(422)).body.error.code).toBe('MOQ_NOT_MET');
      expect((await put(fixture.small.id, 120).expect(422)).body.error.code).toBe('PACK_SIZE_MISMATCH');
      expect((await put(fixture.scarce.id, 31).expect(422)).body.error.code).toBe('INSUFFICIENT_STOCK');

      const cart = (await put(fixture.small.id, 500).expect(200)).body;
      expect(cart.lines[0]).toMatchObject({
        quantity: 500,
        unitPriceMinor: 900,
        lineSubtotalMinor: 450_000,
      });
      expect(cart.canCheckout).toBe(true);

      const after = (
        await http().delete(`/api/v1/cart/items/${fixture.small.id}`).set('authorization', auth).expect(200)
      ).body;
      expect(after.lines).toHaveLength(0);
    });
  });

  describe('checkout quote', () => {
    it('charges CGST+SGST in the seller state and IGST elsewhere, with shipping by pincode', async () => {
      const { auth } = await signUp(app);
      await http()
        .put(`/api/v1/cart/items/${fixture.small.id}`)
        .set('authorization', auth)
        .send({ quantity: 100 })
        .expect(200);

      const delhi = await addAddress(app, auth);
      const local = (
        await http().post('/api/v1/checkout/quote').set('authorization', auth).send({ addressId: delhi }).expect(200)
      ).body;
      // 100 x ₹10.00 = ₹1,000.00; GST 18% = ₹180.00; shipping ₹99 (under the free threshold)
      expect(local).toMatchObject({
        subtotalMinor: 100_000,
        cgstMinor: 9_000,
        sgstMinor: 9_000,
        igstMinor: 0,
        shippingMinor: 9_900,
        totalMinor: 127_900,
      });

      const mumbai = await addAddress(app, auth, {
        city: 'Mumbai',
        stateCode: 'MH',
        pincode: '400001',
      });
      const inter = (
        await http().post('/api/v1/checkout/quote').set('authorization', auth).send({ addressId: mumbai }).expect(200)
      ).body;
      expect(inter).toMatchObject({
        cgstMinor: 0,
        sgstMinor: 0,
        igstMinor: 18_000,
        shippingMinor: 19_900,
      });
    });

    it('refuses an address outside the delivery area', async () => {
      const { auth } = await signUp(app);
      await http()
        .put(`/api/v1/cart/items/${fixture.small.id}`)
        .set('authorization', auth)
        .send({ quantity: 100 })
        .expect(200);
      const far = await addAddress(app, auth, {
        city: 'Shimla',
        stateCode: 'HP',
        pincode: '171001',
      });
      const res = await http()
        .post('/api/v1/checkout/quote')
        .set('authorization', auth)
        .send({ addressId: far })
        .expect(422);
      expect(res.body.error.code).toBe('PINCODE_NOT_SERVICEABLE');
    });
  });

  describe('orders and payments', () => {
    async function readyBuyer(skuId = fixture.small.id, quantity = 100) {
      const buyer = await signUp(app);
      await http().put(`/api/v1/cart/items/${skuId}`).set('authorization', buyer.auth).send({ quantity }).expect(200);
      const addressId = await addAddress(app, buyer.auth);
      return { ...buyer, addressId };
    }
    const place = (auth: string, addressId: string, idempotencyKey: string) =>
      http()
        .post('/api/v1/checkout/orders')
        .set('authorization', auth)
        .set('idempotency-key', idempotencyKey)
        .send({ addressId });

    it('needs an idempotency key, and a retried request returns the same order and reserves stock once', async () => {
      const buyer = await readyBuyer();
      await http()
        .post('/api/v1/checkout/orders')
        .set('authorization', buyer.auth)
        .send({ addressId: buyer.addressId })
        .expect(400);

      const before = await stockOf(fixture.small.id);
      const k = key();
      const [a, b] = await Promise.all([place(buyer.auth, buyer.addressId, k), place(buyer.auth, buyer.addressId, k)]);
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(a.body.id).toBe(b.body.id);
      expect(a.body.status).toBe('PENDING_PAYMENT');
      expect(a.body.paymentSession).toMatchObject({
        provider: 'sandbox',
        sandbox: true,
      });
      expect((await stockOf(fixture.small.id)).reserved).toBe(before.reserved + 100);
    });

    it('confirms only on a verified webhook, once, however often the event is delivered', async () => {
      const buyer = await readyBuyer();
      const order = (await place(buyer.auth, buyer.addressId, key()).expect(200)).body;
      const before = await stockOf(fixture.small.id);
      const event = {
        id: `evt_${randomUUID()}`,
        type: 'payment.succeeded',
        data: {
          providerRef: order.paymentSession.providerRef,
          amountMinor: order.totalMinor,
        },
      };

      expect((await sendWebhook(event, 'wrong-secret-value').expect(401)).body.error.code).toBe('INVALID_SIGNATURE');
      await sendWebhook(event).expect(200);
      const replay = await sendWebhook(event).expect(200);
      expect(replay.body.duplicate).toBe(true);
      // A different event id for the same payment must not decrement stock again either.
      await sendWebhook({ ...event, id: `evt_${randomUUID()}` }).expect(200);

      const after = await stockOf(fixture.small.id);
      expect(after.onHand).toBe(before.onHand - 100);
      expect(after.reserved).toBe(before.reserved - 100);
      const confirmed = (await http().get(`/api/v1/orders/${order.id}`).set('authorization', buyer.auth).expect(200))
        .body;
      expect(confirmed.status).toBe('CONFIRMED');
      expect(confirmed.events.map((e: { status: string }) => e.status)).toEqual(['PENDING_PAYMENT', 'CONFIRMED']);
      const cart = (await http().get('/api/v1/cart').set('authorization', buyer.auth).expect(200)).body;
      expect(cart.lines).toHaveLength(0);
    });

    it('ignores an event whose amount does not match the payment', async () => {
      const buyer = await readyBuyer();
      const order = (await place(buyer.auth, buyer.addressId, key()).expect(200)).body;
      const res = await sendWebhook({
        id: `evt_${randomUUID()}`,
        type: 'payment.succeeded',
        data: { providerRef: order.paymentSession.providerRef, amountMinor: 1 },
      }).expect(200);
      expect(res.body.ignored).toBe('amount mismatch');
      expect((await http().get(`/api/v1/orders/${order.id}`).set('authorization', buyer.auth)).body.status).toBe(
        'PENDING_PAYMENT',
      );
    });

    it('a failed payment releases the stock and keeps the cart for a retry', async () => {
      const buyer = await readyBuyer();
      const before = await stockOf(fixture.small.id);
      const order = (await place(buyer.auth, buyer.addressId, key()).expect(200)).body;
      await http()
        .post(`/api/v1/payments/sandbox/${order.paymentSession.providerRef}/simulate`)
        .set('authorization', buyer.auth)
        .send({ outcome: 'failed' })
        .expect(200);
      expect(await stockOf(fixture.small.id)).toEqual(before);
      expect((await http().get(`/api/v1/orders/${order.id}`).set('authorization', buyer.auth)).body.status).toBe(
        'PAYMENT_FAILED',
      );
      expect((await http().get('/api/v1/cart').set('authorization', buyer.auth)).body.lines).toHaveLength(1);
    });

    it('lets exactly one of two buyers take the last units', async () => {
      const first = await readyBuyer(fixture.scarce.id, 25);
      const second = await readyBuyer(fixture.scarce.id, 25);
      const results = await Promise.all([
        place(first.auth, first.addressId, key()),
        place(second.auth, second.addressId, key()),
      ]);
      expect(results.map((r) => r.status).sort((x, y) => x - y)).toEqual([200, 409]);
      expect(results.find((r) => r.status === 409)?.body.error.code).toBe('INSUFFICIENT_STOCK');
      expect((await stockOf(fixture.scarce.id)).reserved).toBe(25);
    });

    it('expires unpaid orders and returns their stock', async () => {
      const sweep = app.get(OrdersService);
      await sweep.expireStaleReservations(new Date(Date.now() + 24 * 3600_000)); // clear earlier tests' holds
      const buyer = await readyBuyer();
      const before = await stockOf(fixture.small.id);
      const order = (await place(buyer.auth, buyer.addressId, key()).expect(200)).body;
      expect((await stockOf(fixture.small.id)).reserved).toBe(before.reserved + 100);
      const released = await app.get(OrdersService).expireStaleReservations(new Date(Date.now() + 24 * 3600_000));
      expect(released).toBeGreaterThanOrEqual(1);
      expect((await stockOf(fixture.small.id)).reserved).toBe(before.reserved);
      expect((await http().get(`/api/v1/orders/${order.id}`).set('authorization', buyer.auth)).body.status).toBe(
        'EXPIRED',
      );
    });

    it("hides other customers' orders (404) and cancels before packing", async () => {
      const owner = await readyBuyer();
      const stranger = await signUp(app, 'Stranger');
      const order = (await place(owner.auth, owner.addressId, key()).expect(200)).body;
      await http().get(`/api/v1/orders/${order.id}`).set('authorization', stranger.auth).expect(404);
      await http().post(`/api/v1/orders/${order.id}/cancel`).set('authorization', stranger.auth).expect(404);

      const cancelled = (
        await http().post(`/api/v1/orders/${order.id}/cancel`).set('authorization', owner.auth).expect(200)
      ).body;
      expect(cancelled.status).toBe('CANCELLED');
      const again = await http().post(`/api/v1/orders/${order.id}/cancel`).set('authorization', owner.auth).expect(409);
      expect(again.body.error.code).toBe('NOT_CANCELLABLE');

      const list = (await http().get('/api/v1/orders').set('authorization', owner.auth).expect(200)).body;
      expect(list.items.map((o: { id: string }) => o.id)).toContain(order.id);
    });
  });

  it('reports no Android release until one is published', async () => {
    expect((await http().get('/api/v1/releases/android').expect(200)).body).toEqual({ release: null });
  });
});
