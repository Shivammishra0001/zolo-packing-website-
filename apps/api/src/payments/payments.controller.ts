import { randomUUID } from 'node:crypto';
import { Body, Controller, Headers, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { config } from '../config.js';
import { AppError, notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { signPayload } from './payment-provider.js';
import { PaymentsService } from './payments.service.js';

const outcomeBody = z.object({ outcome: z.enum(['succeeded', 'failed']) });

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly prisma: PrismaService,
  ) {}

  /** Provider callbacks. Verified against the raw body; replays and duplicates are ignored. */
  @Public()
  @SkipThrottle()
  @Post('webhooks/payments/:provider')
  @HttpCode(200)
  webhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-zolo-signature') signature: string | undefined,
  ) {
    return this.payments.handleWebhook(provider, req.rawBody, signature);
  }

  /**
   * SANDBOX ONLY. Simulates the customer completing or failing payment. It sends a signed event through
   * the same webhook path a real provider would use. Disabled in production and with any real provider.
   */
  @Post('payments/sandbox/:providerRef/simulate')
  @HttpCode(200)
  async simulate(
    @CurrentUser() user: AuthUser,
    @Param('providerRef') providerRef: string,
    @Body({ schema: outcomeBody }) body: { outcome: 'succeeded' | 'failed' },
  ) {
    if (config().PAYMENT_PROVIDER !== 'sandbox' || config().NODE_ENV === 'production') {
      throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not available');
    }
    const payment = await this.prisma.payment.findFirst({
      where: { providerRef, order: { userId: user.id } },
    });
    if (!payment) throw notFound('Payment');
    const raw = JSON.stringify({
      id: `evt_${randomUUID()}`,
      type: `payment.${body.outcome}`,
      data: { providerRef, amountMinor: payment.amountMinor },
    });
    return this.payments.handleWebhook('sandbox', Buffer.from(raw), signPayload(config().PAYMENT_WEBHOOK_SECRET, raw));
  }
}
