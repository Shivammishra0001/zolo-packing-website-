import { Injectable } from '@nestjs/common';
import { CartService } from '../cart/cart.service.js';
import { config } from '../config.js';
import { notFound, unprocessable } from '../common/errors.js';
import { gstFor, splitGst } from '../common/pricing.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Builds the authoritative price for the signed-in user's cart, delivered to one of their addresses. */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
  ) {}

  async quote(userId: string, addressId: string) {
    const address = await this.prisma.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!address) throw notFound('Address');

    const cart = await this.cart.view(userId);
    if (!cart.lines.length) throw unprocessable('CART_EMPTY', 'Your cart is empty');
    if (!cart.canCheckout) {
      throw unprocessable('CART_NOT_READY', 'Some items in your cart need attention', {
        lines: cart.lines.filter((l) => l.problem).map((l) => ({ skuId: l.skuId, problem: l.problem })),
      });
    }

    const zone = await this.prisma.serviceablePincode.findFirst({
      where: { pincode: address.pincode, isActive: true },
    });
    if (!zone) {
      throw unprocessable('PINCODE_NOT_SERVICEABLE', `We don't deliver to ${address.pincode} yet`, {
        pincode: address.pincode,
      });
    }

    const lines = cart.lines.map((l) => ({
      ...l,
      lineGstMinor: gstFor(l.lineSubtotalMinor, l.gstRateBps),
    }));
    const subtotalMinor = lines.reduce((s, l) => s + l.lineSubtotalMinor, 0);
    const gstMinor = lines.reduce((s, l) => s + l.lineGstMinor, 0);
    const shippingMinor = zone.freeAboveMinor !== null && subtotalMinor >= zone.freeAboveMinor ? 0 : zone.shippingMinor;
    const split = splitGst(gstMinor, config().SELLER_STATE_CODE, address.stateCode);

    return {
      address,
      lines,
      subtotalMinor,
      ...split,
      gstMinor,
      shippingMinor,
      totalMinor: subtotalMinor + gstMinor + shippingMinor,
      deliveryDays: zone.deliveryDays,
    };
  }
}

export type Quote = Awaited<ReturnType<CheckoutService['quote']>>;
