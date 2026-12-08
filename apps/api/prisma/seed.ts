// DEVELOPMENT SEED. Creates a small sample catalogue, one warehouse, stock and serviceable pincodes so
// the storefront can be exercised end to end. Prices and stock here are illustrative, not Zolo's real
// catalogue. It refuses to run with NODE_ENV=production.
//
//   npm run db:seed
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed sample data into production.');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const img = (name: string) => `/images/products/${name}.webp`;

type SkuSeed = {
  code: string;
  label: string;
  dims?: [number, number, number];
  ply?: number;
  gsm?: number;
  moq: number;
  packSize?: number;
  price: number; // paise
  tiers?: [number, number][]; // [minQty, paise]
  stock: number;
};

const catalogue: Array<{
  category: string;
  slug: string;
  name: string;
  material: string;
  image: string;
  customizable?: boolean;
  description: string;
  skus: SkuSeed[];
}> = [
  {
    category: 'boxes',
    slug: 'corrugated-shipping-box',
    name: 'Corrugated Shipping Box',
    material: 'Kraft',
    image: img('corrugated-box'),
    customizable: true,
    description: 'Brown kraft regular slotted carton for shipping and storage.',
    skus: [
      {
        code: 'ZP-CB-3P-S',
        label: '8 x 6 x 4 in, 3 ply',
        dims: [203, 152, 102],
        ply: 3,
        gsm: 150,
        moq: 100,
        packSize: 25,
        price: 1450,
        tiers: [
          [500, 1300],
          [1000, 1180],
        ],
        stock: 4000,
      },
      {
        code: 'ZP-CB-5P-M',
        label: '12 x 10 x 8 in, 5 ply',
        dims: [305, 254, 203],
        ply: 5,
        gsm: 180,
        moq: 50,
        packSize: 25,
        price: 3200,
        tiers: [
          [250, 2950],
          [1000, 2700],
        ],
        stock: 1500,
      },
      {
        code: 'ZP-CB-7P-L',
        label: '18 x 14 x 12 in, 7 ply',
        dims: [457, 356, 305],
        ply: 7,
        gsm: 200,
        moq: 25,
        packSize: 5,
        price: 6800,
        tiers: [[100, 6300]],
        stock: 30,
      },
    ],
  },
  {
    category: 'boxes',
    slug: 'kraft-mailer-box',
    name: 'Kraft Mailer Box',
    material: 'Kraft',
    image: img('mailer-box'),
    customizable: true,
    description: 'Self-locking e-commerce mailer with tuck front. Prints well with one-colour logos.',
    skus: [
      {
        code: 'ZP-MB-S',
        label: '9 x 6 x 2 in, 3 ply E-flute',
        dims: [229, 152, 51],
        ply: 3,
        moq: 100,
        packSize: 50,
        price: 1850,
        tiers: [
          [500, 1650],
          [2000, 1450],
        ],
        stock: 2500,
      },
      {
        code: 'ZP-MB-M',
        label: '12 x 9 x 3 in, 3 ply E-flute',
        dims: [305, 229, 76],
        ply: 3,
        moq: 100,
        packSize: 50,
        price: 2400,
        tiers: [[500, 2150]],
        stock: 1200,
      },
    ],
  },
  {
    category: 'food-packaging',
    slug: 'pizza-box',
    name: 'Pizza Box',
    material: 'Kraft',
    image: img('food-box'),
    description: 'Food-grade corrugated pizza box with vents.',
    skus: [
      {
        code: 'ZP-PZ-10',
        label: '10 in',
        dims: [254, 254, 38],
        ply: 3,
        moq: 200,
        packSize: 50,
        price: 1600,
        tiers: [[1000, 1400]],
        stock: 5000,
      },
      {
        code: 'ZP-PZ-12',
        label: '12 in',
        dims: [305, 305, 38],
        ply: 3,
        moq: 200,
        packSize: 50,
        price: 1900,
        tiers: [[1000, 1700]],
        stock: 3000,
      },
    ],
  },
  {
    category: 'bags',
    slug: 'kraft-paper-bag',
    name: 'Kraft Paper Bag with Handle',
    material: 'Kraft paper',
    image: img('paper-bag'),
    customizable: true,
    description: 'Twisted-handle kraft carry bag for retail and takeaway.',
    skus: [
      {
        code: 'ZP-PB-S',
        label: 'Small, 8 x 4 x 10 in, 120 GSM',
        gsm: 120,
        moq: 200,
        packSize: 100,
        price: 900,
        tiers: [[1000, 780]],
        stock: 6000,
      },
      {
        code: 'ZP-PB-L',
        label: 'Large, 12 x 6 x 14 in, 140 GSM',
        gsm: 140,
        moq: 200,
        packSize: 100,
        price: 1400,
        tiers: [[1000, 1200]],
        stock: 3000,
      },
    ],
  },
  {
    category: 'pouches',
    slug: 'stand-up-zipper-pouch',
    name: 'Stand-up Zipper Pouch',
    material: 'Kraft laminate',
    image: img('pouch'),
    description: 'Resealable stand-up pouch for dry foods, tea and snacks.',
    skus: [
      {
        code: 'ZP-SP-250',
        label: '250 g',
        moq: 500,
        packSize: 100,
        price: 650,
        tiers: [[2000, 560]],
        stock: 10000,
      },
      {
        code: 'ZP-SP-500',
        label: '500 g',
        moq: 500,
        packSize: 100,
        price: 850,
        tiers: [[2000, 740]],
        stock: 8000,
      },
    ],
  },
  {
    category: 'tapes',
    slug: 'printed-branding-tape',
    name: 'Printed Branding Tape',
    material: 'BOPP',
    image: img('branding-tape'),
    customizable: true,
    description: 'BOPP packing tape printed with your logo. 48 mm x 65 m rolls.',
    skus: [
      {
        code: 'ZP-BT-48',
        label: '48 mm x 65 m',
        moq: 36,
        packSize: 6,
        price: 9500,
        tiers: [[144, 8500]],
        stock: 900,
      },
    ],
  },
  {
    category: 'boxes',
    slug: 'rigid-cosmetic-box',
    name: 'Rigid Cosmetic Box',
    material: 'Greyboard with art paper',
    image: img('cosmetic-box'),
    customizable: true,
    description: 'Premium rigid box for skincare and cosmetics, with an insert option.',
    skus: [
      {
        code: 'ZP-RC-S',
        label: '4 x 4 x 2 in',
        dims: [102, 102, 51],
        moq: 250,
        packSize: 50,
        price: 3800,
        tiers: [[1000, 3300]],
        stock: 0,
      },
    ],
  },
  {
    category: 'mailers',
    slug: 'compostable-mailer',
    name: 'Compostable Mailer',
    material: 'PBAT + PLA',
    image: img('compostable-mailer'),
    description: 'Courier mailer made from compostable film, with a peel-and-seal strip.',
    skus: [
      {
        code: 'ZP-CM-10',
        label: '10 x 13 in',
        moq: 100,
        packSize: 50,
        price: 1250,
        tiers: [[1000, 1050]],
        stock: 4000,
      },
      {
        code: 'ZP-CM-14',
        label: '14 x 17 in',
        moq: 100,
        packSize: 50,
        price: 1650,
        tiers: [[1000, 1400]],
        stock: 2500,
      },
    ],
  },
];

const categories = [
  { slug: 'boxes', name: 'Boxes', sortOrder: 1 },
  { slug: 'mailers', name: 'Mailers', sortOrder: 2 },
  { slug: 'food-packaging', name: 'Food packaging', sortOrder: 3 },
  { slug: 'bags', name: 'Bags', sortOrder: 4 },
  { slug: 'pouches', name: 'Pouches', sortOrder: 5 },
  { slug: 'tapes', name: 'Tapes', sortOrder: 6 },
];

const pincodes = [
  {
    pincode: '110001',
    stateCode: 'DL',
    city: 'New Delhi',
    deliveryDays: 2,
    shippingMinor: 9900,
    freeAboveMinor: 500000,
  },
  {
    pincode: '110020',
    stateCode: 'DL',
    city: 'New Delhi',
    deliveryDays: 2,
    shippingMinor: 9900,
    freeAboveMinor: 500000,
  },
  {
    pincode: '122001',
    stateCode: 'HR',
    city: 'Gurugram',
    deliveryDays: 2,
    shippingMinor: 12900,
    freeAboveMinor: 500000,
  },
  {
    pincode: '201301',
    stateCode: 'UP',
    city: 'Noida',
    deliveryDays: 2,
    shippingMinor: 12900,
    freeAboveMinor: 500000,
  },
  {
    pincode: '400001',
    stateCode: 'MH',
    city: 'Mumbai',
    deliveryDays: 4,
    shippingMinor: 19900,
    freeAboveMinor: 1000000,
  },
  {
    pincode: '560001',
    stateCode: 'KA',
    city: 'Bengaluru',
    deliveryDays: 5,
    shippingMinor: 19900,
    freeAboveMinor: 1000000,
  },
];

async function main() {
  const warehouse = await prisma.warehouse.upsert({
    where: { code: 'DEL-01' },
    create: {
      code: 'DEL-01',
      name: 'Delhi warehouse',
      pincode: '110020',
      stateCode: 'DL',
    },
    update: {},
  });

  const categoryIds = new Map<string, string>();
  for (const c of categories) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      create: c,
      update: { name: c.name, sortOrder: c.sortOrder },
    });
    categoryIds.set(c.slug, row.id);
  }

  for (const p of catalogue) {
    const product = await prisma.product.upsert({
      where: { slug: p.slug },
      create: {
        slug: p.slug,
        name: p.name,
        description: p.description,
        material: p.material,
        images: [p.image],
        customizable: p.customizable ?? false,
        status: 'ACTIVE',
        categoryId: categoryIds.get(p.category),
      },
      update: {},
    });
    for (const s of p.skus) {
      const sku = await prisma.sku.upsert({
        where: { code: s.code },
        create: {
          productId: product.id,
          code: s.code,
          label: s.label,
          lengthMm: s.dims?.[0],
          widthMm: s.dims?.[1],
          heightMm: s.dims?.[2],
          ply: s.ply,
          gsm: s.gsm,
          moq: s.moq,
          packSize: s.packSize ?? 1,
          basePriceMinor: s.price,
          tiers: {
            create: (s.tiers ?? []).map(([minQty, unitPriceMinor]) => ({
              minQty,
              unitPriceMinor,
            })),
          },
        },
        update: {},
      });
      await prisma.stockLevel.upsert({
        where: {
          skuId_warehouseId: { skuId: sku.id, warehouseId: warehouse.id },
        },
        create: { skuId: sku.id, warehouseId: warehouse.id, onHand: s.stock },
        update: {},
      });
    }
    const prices = p.skus.flatMap((s) => [s.price, ...(s.tiers ?? []).map(([, price]) => price)]);
    await prisma.product.update({
      where: { id: product.id },
      data: { priceFromMinor: Math.min(...prices) },
    });
  }

  for (const pin of pincodes) {
    await prisma.serviceablePincode.upsert({
      where: { pincode: pin.pincode },
      create: pin,
      update: pin,
    });
  }

  console.log(`Seeded ${catalogue.length} products, ${categories.length} categories, ${pincodes.length} pincodes.`);
}

await main().finally(() => prisma.$disconnect());
