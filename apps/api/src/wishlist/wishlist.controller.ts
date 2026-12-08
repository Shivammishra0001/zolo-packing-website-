import { Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

const uuid = z.uuid();

@Controller('wishlist')
export class WishlistController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId: user.id, product: { status: 'ACTIVE' } },
      orderBy: { addedAt: 'desc' },
      select: {
        addedAt: true,
        product: {
          select: {
            id: true,
            slug: true,
            name: true,
            images: true,
            priceFromMinor: true,
            material: true,
          },
        },
      },
    });
    return {
      items: rows.map(({ product, addedAt }) => ({
        id: product.id,
        slug: product.slug,
        name: product.name,
        material: product.material,
        image: product.images[0] ?? null,
        priceFromMinor: product.priceFromMinor,
        addedAt,
      })),
    };
  }

  @Put(':productId')
  @HttpCode(204)
  async add(@CurrentUser() user: AuthUser, @Param('productId', { schema: uuid }) productId: string) {
    const exists = await this.prisma.product.count({
      where: { id: productId, status: 'ACTIVE' },
    });
    if (!exists) throw notFound('Product');
    await this.prisma.wishlistItem.upsert({
      where: { userId_productId: { userId: user.id, productId } },
      create: { userId: user.id, productId },
      update: {},
    });
  }

  @Delete(':productId')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('productId', { schema: uuid }) productId: string) {
    await this.prisma.wishlistItem.deleteMany({
      where: { userId: user.id, productId },
    });
  }
}
