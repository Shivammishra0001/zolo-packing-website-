import type { Prisma } from '../generated/prisma/client.js';

type Line = { skuId: string; quantity: number };

/**
 * Reserves every line in one warehouse with conditional updates (never read-then-write),
 * so two concurrent orders can't both take the last units. Returns false if any line can't be held;
 * the caller's transaction must then roll back.
 */
export async function reserveAll(tx: Prisma.TransactionClient, warehouseId: string, lines: Line[]) {
  for (const line of lines) {
    const updated = await tx.$executeRaw`
      UPDATE "StockLevel" SET "reserved" = "reserved" + ${line.quantity}
      WHERE "skuId" = ${line.skuId}::uuid AND "warehouseId" = ${warehouseId}::uuid
        AND "onHand" - "reserved" >= ${line.quantity}`;
    if (updated !== 1) return false;
  }
  return true;
}

/** Gives held stock back (payment failed, expired or cancelled before payment). */
export async function releaseAll(tx: Prisma.TransactionClient, warehouseId: string, lines: Line[]) {
  for (const line of lines) {
    await tx.$executeRaw`
      UPDATE "StockLevel" SET "reserved" = GREATEST("reserved" - ${line.quantity}, 0)
      WHERE "skuId" = ${line.skuId}::uuid AND "warehouseId" = ${warehouseId}::uuid`;
  }
}

/** Payment confirmed: the held units leave stock for good. */
export async function commitAll(tx: Prisma.TransactionClient, warehouseId: string, lines: Line[]) {
  for (const line of lines) {
    await tx.$executeRaw`
      UPDATE "StockLevel"
      SET "onHand" = "onHand" - ${line.quantity}, "reserved" = GREATEST("reserved" - ${line.quantity}, 0)
      WHERE "skuId" = ${line.skuId}::uuid AND "warehouseId" = ${warehouseId}::uuid`;
  }
}

/** A confirmed order was cancelled: its units go back on the shelf. */
export async function restockAll(tx: Prisma.TransactionClient, warehouseId: string, lines: Line[]) {
  for (const line of lines) {
    await tx.$executeRaw`
      UPDATE "StockLevel" SET "onHand" = "onHand" + ${line.quantity}
      WHERE "skuId" = ${line.skuId}::uuid AND "warehouseId" = ${warehouseId}::uuid`;
  }
}
