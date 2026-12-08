import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CartService } from './cart.service.js';

const uuid = z.uuid();
const quantityBody = z.object({
  quantity: z.number().int().min(1).max(1_000_000),
});

@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  view(@CurrentUser() user: AuthUser) {
    return this.cart.view(user.id);
  }

  /** Sets the quantity of one product option (adds it if missing). */
  @Put('items/:skuId')
  set(
    @CurrentUser() user: AuthUser,
    @Param('skuId', { schema: uuid }) skuId: string,
    @Body({ schema: quantityBody }) body: { quantity: number },
  ) {
    return this.cart.setQuantity(user.id, skuId, body.quantity);
  }

  @Delete('items/:skuId')
  remove(@CurrentUser() user: AuthUser, @Param('skuId', { schema: uuid }) skuId: string) {
    return this.cart.remove(user.id, skuId);
  }
}
