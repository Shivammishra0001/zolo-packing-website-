import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { config } from '../config.js';
import { AppError, isUniqueViolation } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { commitAll, releaseAll } from '../orders/stock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type PaymentWebhookEvent, verifySignature } from './payment-provider.js';

export type WebhookResult = {
  received: true;
  duplicate?: boolean;
  ignored?: string;
};

/**
 * Applies verified payment events. Order confirmation only ever happens here, never because a client
 * says payment worked. Each provider event id is processed once.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async handleWebhook(
    provider: string,
    rawBody: Buffer | undefined,
    signature: string | undefined,
  ): Promise<WebhookResult> {
    if (provider !== config().PAYMENT_PROVIDER)
      throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Unknown payment provider');
    if (!rawBody || !verifySignature(config().PAYMENT_WEBHOOK_SECRET, rawBody, signature)) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_SIGNATURE', 'Webhook signature is missing or invalid');
    }
    let event: PaymentWebhookEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8')) as PaymentWebhookEvent;
    } catch {
      throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_PAYLOAD', 'Webhook body is not JSON');
    }
    if (!event?.id || !event.type || !event.data?.providerRef) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_PAYLOAD', 'Webhook event is incomplete');
    }
    return this.apply(provider, event);
  }

  private async apply(provider: string, event: PaymentWebhookEvent): Promise<WebhookResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.paymentEvent.create({
          data: {
            provider,
            eventId: event.id,
            type: event.type,
            payload: event as unknown as Prisma.InputJsonValue,
          },
        });
        const payment = await tx.payment.findUnique({
          where: { providerRef: event.data.providerRef },
          include: { order: { include: { items: true } } },
        });
        if (!payment) return { received: true, ignored: 'unknown payment' } as const;
        if (event.data.amountMinor !== payment.amountMinor) {
          this.logger.warn(
            `Amount mismatch on ${payment.providerRef}: expected ${payment.amountMinor}, got ${event.data.amountMinor}`,
          );
          return { received: true, ignored: 'amount mismatch' } as const;
        }
        const { order } = payment;
        const lines = order.items.map((i) => ({
          skuId: i.skuId,
          quantity: i.quantity,
        }));

        if (event.type === 'payment.succeeded') {
          const moved = await tx.payment.updateMany({
            where: { id: payment.id, status: 'CREATED' },
            data: { status: 'SUCCEEDED' },
          });
          if (!moved.count)
            return {
              received: true,
              ignored: 'payment already settled',
            } as const;
          const confirmed = await tx.order.updateMany({
            where: { id: order.id, status: 'PENDING_PAYMENT' },
            data: { status: 'CONFIRMED', reservationExpiresAt: null },
          });
          if (confirmed.count) {
            await commitAll(tx, order.warehouseId, lines);
            await tx.orderStatusEvent.create({
              data: {
                orderId: order.id,
                status: 'CONFIRMED',
                note: 'Payment received',
              },
            });
            // The cart is cleared only now: a failed payment leaves it intact for a retry.
            await tx.cartItem.deleteMany({
              where: {
                cart: { userId: order.userId },
                skuId: { in: lines.map((l) => l.skuId) },
              },
            });
          } else {
            // Paid after the order expired or was cancelled: money is held, stock was released. Needs a refund.
            await tx.orderStatusEvent.create({
              data: {
                orderId: order.id,
                status: order.status,
                note: 'Payment received after the order closed. Refund due.',
              },
            });
          }
          return { received: true } as const;
        }

        if (event.type === 'payment.failed') {
          const moved = await tx.payment.updateMany({
            where: { id: payment.id, status: 'CREATED' },
            data: { status: 'FAILED' },
          });
          if (!moved.count)
            return {
              received: true,
              ignored: 'payment already settled',
            } as const;
          const failed = await tx.order.updateMany({
            where: { id: order.id, status: 'PENDING_PAYMENT' },
            data: { status: 'PAYMENT_FAILED', reservationExpiresAt: null },
          });
          if (failed.count) {
            await releaseAll(tx, order.warehouseId, lines);
            await tx.orderStatusEvent.create({
              data: {
                orderId: order.id,
                status: 'PAYMENT_FAILED',
                note: 'Payment failed',
              },
            });
          }
          return { received: true } as const;
        }
        return {
          received: true,
          ignored: `unhandled type ${String(event.type)}`,
        } as const;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return { received: true, duplicate: true };
      throw error;
    }
  }
}
