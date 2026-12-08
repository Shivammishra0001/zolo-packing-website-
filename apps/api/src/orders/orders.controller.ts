import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { AppError } from '../common/errors.js';
import { cursorQuery } from '../common/pagination.js';
import { OrdersService } from './orders.service.js';

const uuid = z.uuid();
const placeBody = z.object({ addressId: z.uuid() });
const listQuery = z.object(cursorQuery);
const idempotencyKey = z.string().regex(/^[\w-]{16,100}$/);

@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Requires an Idempotency-Key header: resending the same key returns the same order. */
  @Post('checkout/orders')
  @HttpCode(200)
  place(
    @CurrentUser() user: AuthUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body({ schema: placeBody }) body: { addressId: string },
  ) {
    const parsed = idempotencyKey.safeParse(key);
    if (!parsed.success) {
      throw new AppError(
        400,
        'IDEMPOTENCY_KEY_REQUIRED',
        'Send an Idempotency-Key header (16-100 letters, digits, - or _)',
      );
    }
    return this.orders.place(user.id, body.addressId, parsed.data);
  }

  @Get('orders')
  list(@CurrentUser() user: AuthUser, @Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.orders.list(user.id, query.limit, query.cursor);
  }

  @Get('orders/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', { schema: uuid }) id: string) {
    return this.orders.get(user.id, id);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', { schema: uuid }) id: string) {
    return this.orders.cancel(user.id, id);
  }
}
