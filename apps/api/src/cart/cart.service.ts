import { Injectable } from '@nestjs/common';
import { available } from '../catalogue/catalogue.service.js';
import { notFound, unprocessable } from '../common/errors.js';
import { quantityProblem, unitPriceFor } from '../common/pricing.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const lineInclude = {
  sku: {
    include: {
      tiers: true,
      stock: { select: { onHand: true, reserved: true } },
      product: {
        select: {
          id: true,
          slug: true,
          name: true,
          images: true,
          status: true,
        },
      },
    },
  },
} satisfies Prisma.CartItemInclude;

type LineRow = Prisma.CartItemGetPayload<{ include: typeof lineInclude }>;

export type CartLine = ReturnType<typeof toLine>;

function toLine(row: LineRow) {
  const { sku } = row;
  const unitPriceMinor = unitPriceFor(sku.basePriceMinor, sku.tiers, row.quantity);
  const free = available(sku.stock);
  const problem =
    !sku.isActive || sku.product.status !== 'ACTIVE'
      ? { code: 'UNAVAILABLE', message: 'No longer available' }
      : (quantityProblem(row.quantity, sku.moq, sku.packSize) ??
        (free < row.quantity
          ? {
              code: 'INSUFFICIENT_STOCK',
              message: `Only ${free} units in stock`,
            }
          : null));
  return {
    skuId: sku.id,
    skuCode: sku.code,
    skuLabel: sku.label,
    productId: sku.product.id,
    productSlug: sku.product.slug,
    productName: sku.product.name,
    image: sku.product.images[0] ?? null,
    quantity: row.quantity,
    moq: sku.moq,
    packSize: sku.packSize,
    available: free,
    unitPriceMinor,
    gstRateBps: sku.gstRateBps,
    lineSubtotalMinor: unitPriceMinor * row.quantity,
    problem,
  };
}

/** The server-side cart. Prices, MOQ and stock are always recomputed here, never taken from the client. */
@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async view(userId: string) {
    const rows = await this.prisma.cartItem.findMany({
      where: { cart: { userId } },
      include: lineInclude,
      orderBy: { addedAt: 'asc' },
    });
    const lines = rows.map(toLine);
    return {
      lines,
      itemCount: lines.length,
      subtotalMinor: lines.reduce((sum, l) => sum + l.lineSubtotalMinor, 0),
      canCheckout: lines.length > 0 && lines.every((l) => !l.problem),
    };
  }

  async setQuantity(userId: string, skuId: string, quantity: number) {
    const sku = await this.prisma.sku.findFirst({
      where: { id: skuId, isActive: true, product: { status: 'ACTIVE' } },
      include: { stock: { select: { onHand: true, reserved: true } } },
    });
    if (!sku) throw notFound('Product option');
    const problem = quantityProblem(quantity, sku.moq, sku.packSize);
    if (problem)
      throw unprocessable(problem.code, problem.message, {
        moq: sku.moq,
        packSize: sku.packSize,
      });
    const free = available(sku.stock);
    if (free < quantity)
      throw unprocessable('INSUFFICIENT_STOCK', `Only ${free} units in stock`, {
        available: free,
      });

    const cart = await this.prisma.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    await this.prisma.cartItem.upsert({
      where: { cartId_skuId: { cartId: cart.id, skuId } },
      create: { cartId: cart.id, skuId, quantity },
      update: { quantity },
    });
    return this.view(userId);
  }

  async remove(userId: string, skuId: string) {
    await this.prisma.cartItem.deleteMany({
      where: { skuId, cart: { userId } },
    });
    return this.view(userId);
  }
}
