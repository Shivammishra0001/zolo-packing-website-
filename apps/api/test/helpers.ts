import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordHasher } from '@nestjs/authentication';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { configureApp } from '../src/bootstrap.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export async function createApp() {
  const { AppModule } = await import('../src/app.module.js');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .overrideProvider(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .compile();
  const app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app);
  await app.init();
  return app;
}

/** Empties every table, so each test file starts from nothing. Test database only (see global-setup). */
export async function resetDatabase(prisma: PrismaService) {
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  if (!/test/i.test(db)) throw new Error(`Refusing to empty "${db}": not a test database`);
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

/** A small catalogue: one box with two sizes and tiers, one scarce item, one warehouse, two pincodes. */
export async function seedCatalogue(prisma: PrismaService) {
  const warehouse = await prisma.warehouse.create({
    data: { code: 'T-01', name: 'Test', pincode: '110020', stateCode: 'DL' },
  });
  const category = await prisma.category.create({
    data: { slug: 'boxes', name: 'Boxes' },
  });
  const box = await prisma.product.create({
    data: {
      slug: 'test-box',
      name: 'Test Box',
      material: 'Kraft',
      status: 'ACTIVE',
      categoryId: category.id,
      priceFromMinor: 900,
    },
  });
  const small = await prisma.sku.create({
    data: {
      productId: box.id,
      code: 'TB-S',
      label: 'Small',
      moq: 100,
      packSize: 50,
      basePriceMinor: 1000,
      gstRateBps: 1800,
      tiers: { create: [{ minQty: 500, unitPriceMinor: 900 }] },
    },
  });
  const scarce = await prisma.sku.create({
    data: {
      productId: box.id,
      code: 'TB-L',
      label: 'Large',
      moq: 10,
      packSize: 1,
      basePriceMinor: 5000,
      gstRateBps: 1200,
    },
  });
  const draft = await prisma.product.create({
    data: { slug: 'hidden-draft', name: 'Hidden Draft', status: 'DRAFT' },
  });
  await prisma.stockLevel.createMany({
    data: [
      { skuId: small.id, warehouseId: warehouse.id, onHand: 10_000 },
      { skuId: scarce.id, warehouseId: warehouse.id, onHand: 30 },
    ],
  });
  await prisma.serviceablePincode.createMany({
    data: [
      {
        pincode: '110001',
        stateCode: 'DL',
        city: 'New Delhi',
        deliveryDays: 2,
        shippingMinor: 9900,
        freeAboveMinor: 500_000,
      },
      {
        pincode: '400001',
        stateCode: 'MH',
        city: 'Mumbai',
        deliveryDays: 4,
        shippingMinor: 19900,
        freeAboveMinor: null,
      },
    ],
  });
  return { warehouse, box, small, scarce, draft };
}

let counter = 0;
/** Registers a customer through the real route and returns their tokens. */
export async function signUp(app: INestApplication, name = 'Asha') {
  counter++;
  const email = `${name.toLowerCase()}.${Date.now()}.${counter}@example.test`;
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({ name, email, password: 'correct horse battery' })
    .expect(201);
  return {
    email,
    user: res.body.user,
    accessToken: res.body.accessToken as string,
    refreshToken: res.body.refreshToken as string,
    auth: `Bearer ${res.body.accessToken}`,
  };
}

export async function addAddress(app: INestApplication, auth: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app.getHttpServer())
    .post('/api/v1/addresses')
    .set('authorization', auth)
    .send({
      name: 'Asha',
      phone: '9876543210',
      line1: '12 Market Rd',
      city: 'New Delhi',
      stateCode: 'DL',
      pincode: '110001',
      ...overrides,
    })
    .expect(201);
  return res.body.id as string;
}
