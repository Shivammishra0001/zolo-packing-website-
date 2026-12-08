import { z } from 'zod';

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lower-case letters, digits and dashes')
  .max(120);
/** Image URLs: HTTPS, or a path served by the storefront (/images/...). Uploads come with object storage. */
const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v.startsWith('https://') || /^\/images\/[\w./-]+$/.test(v), 'Use an https:// URL or a /images/ path');

export const productBody = z.object({
  name: z.string().trim().min(2).max(160),
  slug: slug.optional(),
  description: z.string().trim().max(10_000).default(''),
  material: z.string().trim().max(120).nullable().optional(),
  categoryId: z.uuid().nullable().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
  customizable: z.boolean().default(false),
  images: z.array(imageUrl).max(12).default([]),
});
export const productPatch = productBody.partial();

const tier = z.object({
  minQty: z.number().int().min(2).max(10_000_000),
  unitPriceMinor: z.number().int().min(1).max(100_000_000),
});
const mm = z.number().int().min(1).max(100_000).nullable().optional();

export const skuBody = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{1,39}$/, 'Use 2-40 letters, digits or dashes'),
  label: z.string().trim().min(1).max(120),
  lengthMm: mm,
  widthMm: mm,
  heightMm: mm,
  ply: z.number().int().min(1).max(15).nullable().optional(),
  gsm: z.number().int().min(10).max(2000).nullable().optional(),
  color: z.string().trim().max(60).nullable().optional(),
  moq: z.number().int().min(1).max(10_000_000).default(1),
  packSize: z.number().int().min(1).max(100_000).default(1),
  basePriceMinor: z.number().int().min(1).max(100_000_000),
  /** GST slabs used for packaging goods. */
  gstRateBps: z.union([z.literal(0), z.literal(500), z.literal(1200), z.literal(1800), z.literal(2800)]).default(1800),
  isActive: z.boolean().default(true),
  tiers: z
    .array(tier)
    .max(10)
    .default([])
    .refine((t) => new Set(t.map((x) => x.minQty)).size === t.length, 'Each tier needs a different minimum quantity'),
});
export const skuPatch = skuBody.omit({ code: true }).partial();

export const stockBody = z.object({
  warehouseId: z.uuid(),
  delta: z
    .number()
    .int()
    .min(-10_000_000)
    .max(10_000_000)
    .refine((v) => v !== 0, 'Enter how many units to add or remove'),
  reason: z.string().trim().min(3).max(300),
});
