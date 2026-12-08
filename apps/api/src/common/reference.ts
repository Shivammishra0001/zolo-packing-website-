import { randomBytes } from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Human reference like ZP-261208-7F3KQ: prefix, UTC date, 5 unambiguous random characters. */
export function referenceNumber(prefix: string, now = new Date()) {
  const date = now.toISOString().slice(2, 10).replaceAll('-', '');
  const suffix = Array.from(randomBytes(5), (b) => CROCKFORD[b % 32]).join('');
  return `${prefix}-${date}-${suffix}`;
}
