import { z } from 'zod';
import { gstinState, normalizeIndianMobile } from '../addresses/india.js';

const email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
const phone = z
  .string()
  .max(20)
  .transform((v, ctx) => {
    const normalized = normalizeIndianMobile(v);
    if (!normalized)
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid 10-digit Indian mobile number',
      });
    return normalized ?? v;
  });

export const gstinSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => gstinState(v) !== null, 'Enter a valid 15-character GSTIN');

/** A business account names its company; the GSTIN is optional for unregistered buyers. */
const businessSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  gstin: z.preprocess((v) => (v === '' ? undefined : v), gstinSchema.optional()),
});

export const registerSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: email.optional(),
    phone: phone.optional(),
    password: z.string().min(8, 'Password must be at least 8 characters').max(200),
    accountType: z.enum(['PERSONAL', 'BUSINESS']).default('PERSONAL'),
    business: businessSchema.optional(),
  })
  .refine((v) => v.email || v.phone, {
    message: 'Email or mobile number is required',
    path: ['email'],
  })
  .refine((v) => v.accountType !== 'BUSINESS' || v.business, {
    message: 'Company name is required for a business account',
    path: ['business', 'companyName'],
  });

/** Sign in with an email address or an Indian mobile number. */
export const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(200),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/** Native apps send the refresh token in the body. Web clients send no body: theirs is an HttpOnly cookie. */
export const optionalRefreshSchema = z.preprocess(
  (v) => v ?? {},
  z.object({ refreshToken: z.string().min(1).max(512).optional() }),
);
