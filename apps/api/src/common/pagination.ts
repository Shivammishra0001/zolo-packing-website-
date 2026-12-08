import { z } from 'zod';

export const cursorQuery = {
  limit: z.coerce.number().int().min(1).max(60).default(24),
  cursor: z.string().max(200).optional(),
};

/** Opaque cursor: base64url of a JSON tuple. */
export const encodeCursor = (value: unknown[]) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function decodeCursor<T extends unknown[]>(cursor: string | undefined): T | null {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    return Array.isArray(value) ? (value as T) : null;
  } catch {
    return null;
  }
}

export type Page<T> = { items: T[]; nextCursor: string | null };
