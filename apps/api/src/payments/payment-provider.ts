import { createHmac, timingSafeEqual } from 'node:crypto';

/** What the storefront needs to take the customer to payment. */
export type PaymentSession = {
  provider: string;
  providerRef: string;
  /** Sandbox only: payment is simulated, no money moves. */
  sandbox: boolean;
  /** Hosted checkout URL for real providers. Null for the sandbox. */
  checkoutUrl: string | null;
};

export type PaymentEventType = 'payment.succeeded' | 'payment.failed';

export type PaymentWebhookEvent = {
  id: string;
  type: PaymentEventType;
  data: { providerRef: string; amountMinor: number };
};

/**
 * Webhook signatures: header `x-zolo-signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`.
 * A real provider adapter verifies its own format and maps events to PaymentWebhookEvent.
 */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function signPayload(secret: string, rawBody: string, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${v1}`;
}

export function verifySignature(
  secret: string,
  rawBody: Buffer,
  header: string | undefined,
  now = Date.now(),
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]));
  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp) || !parts.v1) return false;
  if (Math.abs(now / 1000 - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false; // replay window
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
  const given = Buffer.from(parts.v1, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
