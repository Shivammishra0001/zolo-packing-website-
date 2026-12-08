import { z } from 'zod';
import { PINCODE_PATTERN } from '../addresses/india.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-31');

export const rfqBody = z.object({
  title: z.string().trim().min(3).max(160),
  notes: z.string().trim().max(4000).default(''),
  pincode: z.string().regex(PINCODE_PATTERN, 'Enter a valid 6-digit PIN code'),
  neededBy: isoDate.optional(),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(3).max(500),
        quantity: z.number().int().min(1).max(10_000_000),
        skuId: z.uuid().optional(),
      }),
    )
    .min(1)
    .max(20),
});

export const acceptBody = z.object({ quoteVersionId: z.uuid(), addressId: z.uuid() });

export const quoteBody = z.object({
  lines: z
    .array(
      z.object({
        skuId: z.uuid(),
        quantity: z.number().int().min(1).max(10_000_000),
        unitPriceMinor: z.number().int().min(1).max(100_000_000),
      }),
    )
    .min(1)
    .max(50),
  shippingMinor: z.number().int().min(0).max(100_000_000),
  validUntil: z.iso.datetime({ offset: true }),
  note: z.string().trim().max(2000).default(''),
});

export const declineBody = z.object({ reason: z.string().trim().min(3).max(1000) });
