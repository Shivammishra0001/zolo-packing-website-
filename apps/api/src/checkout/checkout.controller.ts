import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CheckoutService } from './checkout.service.js';

const quoteBody = z.object({ addressId: z.uuid() });

@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  /** The final price (items, GST, shipping) before payment. Computed on the server from the saved cart. */
  @Post('quote')
  @HttpCode(200)
  quote(@CurrentUser() user: AuthUser, @Body({ schema: quoteBody }) body: { addressId: string }) {
    return this.checkout.quote(user.id, body.addressId);
  }
}
