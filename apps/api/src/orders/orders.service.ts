import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { CheckoutService } from '../checkout/checkout.service.js';
import { config } from '../config.js';
import { conflict, isUniqueViolation, notFound } from '../common/errors.js';
import { decodeCursor, encodeCursor } from '../common/pagination.js';
import { referenceNumber } from '../common/reference.js';
import type { OrderStatus, Prisma } from '../generated/prisma/client.js';
import type { PaymentSession } from '../payments/payment-provider.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { releaseAll, reserveAll, restockAll } from './stock.js';

const detailInclude = {
  items: true,
  events: { orderBy: { at: 'asc' } },
  payments: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      provider: true,
      providerRef: true,
      status: true,
      amountMinor: true,
      createdAt: true,
    },
  },
} satisfies Prisma.OrderInclude;

const orderNumber = () => referenceNumber('ZP');

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  static readonly detailInclude = detailInclude;

  private readonly logger = new Logger(OrdersService.name);
  private sweeper?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly checkout: CheckoutService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    if (config().NODE_ENV === 'test') return;
    this.sweeper = setInterval(() => {
      this.expireStaleReservations().catch((e) => this.logger.error('Reservation sweep failed', e));
    }, 60_000);
    this.sweeper.unref();
  }

  onModuleDestroy() {
    clearInterval(this.sweeper);
  }

  /**
   * Places an order from the cart. The same idempotency key always returns the same order, so a retried
   * request (double tap, network drop) never creates a second order or holds stock twice.
   */
  async place(userId: string, addressId: string, idempotencyKey: string) {
    const existing = await this.prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: detailInclude,
    });
    if (existing) return this.withSession(existing);

    const quote = await this.checkout.quote(userId, addressId);
    return this.createWithReservation({
      userId,
      idempotencyKey,
      priced: quote,
      note: 'Order placed, awaiting payment',
    });
  }

  /**
   * Holds stock for every line in the first warehouse that has all of it, and creates the order with its
   * payment in the same transaction. Used by checkout and by accepted B2B quotes. Prices must already be
   * authoritative (computed on the server); nothing here trusts the client.
   */
  async createWithReservation(input: {
    userId: string;
    idempotencyKey: string;
    priced: PricedOrder;
    note: string;
    quoteVersionId?: string;
  }) {
    const { userId, idempotencyKey, priced: quote } = input;
    const lines = quote.lines.map((l) => ({ skuId: l.skuId, quantity: l.quantity }));
    const warehouses = await this.prisma.warehouse.findMany({
      orderBy: { code: 'asc' },
      select: { id: true },
    });
    const expiresAt = new Date(Date.now() + config().RESERVATION_MINUTES * 60_000);

    for (const warehouse of warehouses) {
      try {
        const order = await this.prisma.$transaction(async (tx) => {
          if (!(await reserveAll(tx, warehouse.id, lines))) throw new NoStockHere();
          return tx.order.create({
            data: {
              number: orderNumber(),
              userId,
              idempotencyKey,
              warehouseId: warehouse.id,
              quoteVersionId: input.quoteVersionId,
              shippingAddress: {
                name: quote.address.name,
                phone: quote.address.phone,
                line1: quote.address.line1,
                line2: quote.address.line2,
                city: quote.address.city,
                stateCode: quote.address.stateCode,
                pincode: quote.address.pincode,
              },
              subtotalMinor: quote.subtotalMinor,
              cgstMinor: quote.cgstMinor,
              sgstMinor: quote.sgstMinor,
              igstMinor: quote.igstMinor,
              shippingMinor: quote.shippingMinor,
              totalMinor: quote.totalMinor,
              reservationExpiresAt: expiresAt,
              items: {
                create: quote.lines.map((l) => ({
                  skuId: l.skuId,
                  productName: l.productName,
                  productSlug: l.productSlug,
                  skuCode: l.skuCode,
                  skuLabel: l.skuLabel,
                  image: l.image,
                  quantity: l.quantity,
                  unitPriceMinor: l.unitPriceMinor,
                  gstRateBps: l.gstRateBps,
                  lineSubtotalMinor: l.lineSubtotalMinor,
                  lineGstMinor: l.lineGstMinor,
                })),
              },
              events: { create: { status: 'PENDING_PAYMENT', note: input.note } },
              payments: {
                create: {
                  provider: config().PAYMENT_PROVIDER,
                  providerRef: `pay_${randomUUID()}`,
                  amountMinor: quote.totalMinor,
                },
              },
            },
            include: detailInclude,
          });
        });
        return this.withSession(order);
      } catch (error) {
        if (error instanceof NoStockHere) continue;
        if (isUniqueViolation(error)) {
          // A concurrent request with the same key won the race: return its order.
          const raced = await this.prisma.order.findUnique({
            where: { userId_idempotencyKey: { userId, idempotencyKey } },
            include: detailInclude,
          });
          if (raced) return this.withSession(raced);
        }
        throw error;
      }
    }
    throw conflict('INSUFFICIENT_STOCK', 'Some items just went out of stock. Please review your cart.');
  }

  async list(userId: string, limit: number, cursor?: string) {
    const after = decodeCursor<[string, string]>(cursor);
    const where: Prisma.OrderWhereInput = { userId };
    if (after) {
      const at = new Date(after[0]);
      where.OR = [{ placedAt: { lt: at } }, { placedAt: at, id: { lt: after[1] } }];
    }
    const rows = await this.prisma.order.findMany({
      where,
      orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        number: true,
        status: true,
        totalMinor: true,
        placedAt: true,
        items: {
          select: { productName: true, image: true, quantity: true },
          take: 3,
        },
        _count: { select: { items: true } },
      },
    });
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return {
      items: items.map(({ _count, ...o }) => ({
        ...o,
        itemCount: _count.items,
      })),
      nextCursor: rows.length > limit && last ? encodeCursor([last.placedAt.toISOString(), last.id]) : null,
    };
  }

  /** Someone else's order is simply "not found". */
  async get(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: detailInclude,
    });
    if (!order) throw notFound('Order');
    return this.withSession(order);
  }

  /** Customers can cancel until the order is packed. A paid order is restocked and flagged for refund. */
  async cancel(userId: string, orderId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, userId },
        include: { items: true },
      });
      if (!order) throw notFound('Order');
      const from: OrderStatus[] = ['PENDING_PAYMENT', 'CONFIRMED'];
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: { in: from } },
        data: { status: 'CANCELLED', reservationExpiresAt: null },
      });
      if (!count) throw conflict('NOT_CANCELLABLE', 'This order can no longer be cancelled');
      const lines = order.items.map((i) => ({
        skuId: i.skuId,
        quantity: i.quantity,
      }));
      if (order.status === 'PENDING_PAYMENT') {
        await releaseAll(tx, order.warehouseId, lines);
        await tx.order.update({
          where: { id: order.id },
          data: {
            events: {
              create: {
                status: 'CANCELLED',
                note: 'Cancelled by customer before payment',
              },
            },
          },
        });
      } else {
        await restockAll(tx, order.warehouseId, lines);
        await tx.order.update({
          where: { id: order.id },
          data: {
            events: {
              create: {
                status: 'CANCELLED',
                note: 'Cancelled by customer. Refund due.',
              },
            },
          },
        });
      }
      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: detailInclude,
      });
    });
  }

  /**
   * Staff move an order along fulfilment, or cancel it. Each step is a conditional update on the current
   * status, so two staff clicking at once can't apply the same step twice. Cancelling gives stock back.
   */
  async staffTransition(orderId: string, to: StaffOrderStatus, actorId: string, note?: string) {
    const from: OrderStatus[] = [...STAFF_TRANSITIONS[to]];
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
      if (!order) throw notFound('Order');
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: { in: from } },
        data: { status: to, ...(to === 'CANCELLED' && { reservationExpiresAt: null }) },
      });
      if (!count) {
        throw conflict(
          'INVALID_TRANSITION',
          `An order that is ${order.status.toLowerCase().replace('_', ' ')} can't be marked ${to.toLowerCase()}`,
          {
            from: order.status,
            to,
          },
        );
      }
      if (to === 'CANCELLED') {
        const lines = order.items.map((i) => ({ skuId: i.skuId, quantity: i.quantity }));
        if (order.status === 'PENDING_PAYMENT') await releaseAll(tx, order.warehouseId, lines);
        else await restockAll(tx, order.warehouseId, lines);
      }
      const paid = order.status !== 'PENDING_PAYMENT';
      const defaultNote: Record<StaffOrderStatus, string> = {
        PACKED: 'Packed and ready to ship',
        SHIPPED: 'Handed to the courier',
        DELIVERED: 'Delivered',
        CANCELLED: paid ? 'Cancelled by Zolo. Refund due.' : 'Cancelled by Zolo before payment',
      };
      await tx.orderStatusEvent.create({
        data: { orderId: order.id, status: to, note: note?.trim() || defaultNote[to] },
      });
      await this.audit.record(
        {
          actorId,
          action: 'order.status',
          entity: 'Order',
          entityId: order.id,
          data: { from: order.status, to, note: note ?? null },
        },
        tx,
      );
      return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: detailInclude });
    });
  }

  /** Unpaid orders past their hold time give their stock back. Safe to run on several instances. */
  async expireStaleReservations(now = new Date()) {
    const stale = await this.prisma.order.findMany({
      where: { status: 'PENDING_PAYMENT', reservationExpiresAt: { lt: now } },
      select: { id: true },
      take: 200,
    });
    let expired = 0;
    for (const { id } of stale) {
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.order.updateMany({
          where: { id, status: 'PENDING_PAYMENT' },
          data: { status: 'EXPIRED', reservationExpiresAt: null },
        });
        if (!count) return; // paid or cancelled meanwhile
        const order = await tx.order.findUniqueOrThrow({
          where: { id },
          include: { items: true },
        });
        await releaseAll(
          tx,
          order.warehouseId,
          order.items.map((i) => ({ skuId: i.skuId, quantity: i.quantity })),
        );
        await tx.orderStatusEvent.create({
          data: {
            orderId: id,
            status: 'EXPIRED',
            note: 'Payment not received in time',
          },
        });
        expired++;
      });
    }
    return expired;
  }

  private withSession<
    T extends {
      status: OrderStatus;
      payments: { provider: string; providerRef: string; status: string }[];
    },
  >(order: T) {
    const payment = order.payments[0];
    const session: PaymentSession | null =
      order.status === 'PENDING_PAYMENT' && payment?.status === 'CREATED'
        ? {
            provider: payment.provider,
            providerRef: payment.providerRef,
            sandbox: payment.provider === 'sandbox',
            checkoutUrl: null,
          }
        : null;
    return { ...order, paymentSession: session };
  }
}

class NoStockHere extends Error {}

/** Statuses staff may set, and the statuses each may be reached from. Payment states are set by webhooks only. */
export const STAFF_TRANSITIONS = {
  PACKED: ['CONFIRMED'],
  SHIPPED: ['PACKED'],
  DELIVERED: ['SHIPPED'],
  CANCELLED: ['PENDING_PAYMENT', 'CONFIRMED', 'PACKED'],
} as const satisfies Record<string, readonly OrderStatus[]>;
export type StaffOrderStatus = keyof typeof STAFF_TRANSITIONS;

/** Everything an order needs, already priced on the server. Checkout quotes and accepted B2B quotes both fit. */
export type PricedOrder = {
  address: {
    name: string;
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    stateCode: string;
    pincode: string;
  };
  lines: {
    skuId: string;
    productName: string;
    productSlug: string;
    skuCode: string;
    skuLabel: string;
    image: string | null;
    quantity: number;
    unitPriceMinor: number;
    gstRateBps: number;
    lineSubtotalMinor: number;
    lineGstMinor: number;
  }[];
  subtotalMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  shippingMinor: number;
  totalMinor: number;
};
