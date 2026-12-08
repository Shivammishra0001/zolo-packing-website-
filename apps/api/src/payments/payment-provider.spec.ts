import { signPayload, verifySignature } from './payment-provider.js';

const secret = 'test-secret-0123456789';
const body = JSON.stringify({ id: 'evt_1', type: 'payment.succeeded' });

describe('webhook signatures', () => {
  it('accepts a correct, fresh signature', () => {
    expect(verifySignature(secret, Buffer.from(body), signPayload(secret, body))).toBe(true);
  });
  it('rejects a tampered body', () => {
    expect(verifySignature(secret, Buffer.from(body + ' '), signPayload(secret, body))).toBe(false);
  });
  it('rejects the wrong secret', () => {
    expect(verifySignature(secret, Buffer.from(body), signPayload('another-secret-xyz', body))).toBe(false);
  });
  it('rejects a signature outside the replay window', () => {
    const old = Math.floor(Date.now() / 1000) - 3600;
    expect(verifySignature(secret, Buffer.from(body), signPayload(secret, body, old))).toBe(false);
  });
  it('rejects a missing or malformed header', () => {
    expect(verifySignature(secret, Buffer.from(body), undefined)).toBe(false);
    expect(verifySignature(secret, Buffer.from(body), 'v1=abc')).toBe(false);
  });
});
