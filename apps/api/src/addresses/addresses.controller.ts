import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { INDIAN_STATES, normalizeIndianMobile, PINCODE_PATTERN } from './india.js';

const uuid = z.uuid();
const addressSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().transform((v, ctx) => {
    const normalized = normalizeIndianMobile(v);
    if (!normalized)
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid 10-digit Indian mobile number',
      });
    return normalized ?? v;
  }),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(80),
  stateCode: z
    .string()
    .transform((v) => v.toUpperCase())
    .refine((v) => v in INDIAN_STATES, 'Choose a state'),
  pincode: z.string().regex(PINCODE_PATTERN, 'Enter a valid 6-digit PIN code'),
  isDefault: z.boolean().optional(),
});
type AddressInput = z.infer<typeof addressSchema>;

@Controller('addresses')
export class AddressesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const items = await this.prisma.address.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return { items };
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body({ schema: addressSchema }) body: AddressInput) {
    return this.prisma.$transaction(async (tx) => {
      const isFirst = (await tx.address.count({ where: { userId: user.id } })) === 0;
      const isDefault = body.isDefault || isFirst;
      if (isDefault)
        await tx.address.updateMany({
          where: { userId: user.id },
          data: { isDefault: false },
        });
      return tx.address.create({
        data: { ...body, isDefault, userId: user.id },
      });
    });
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: addressSchema.partial() }) body: Partial<AddressInput>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (body.isDefault)
        await tx.address.updateMany({
          where: { userId: user.id },
          data: { isDefault: false },
        });
      const { count } = await tx.address.updateMany({
        where: { id, userId: user.id },
        data: body,
      });
      if (!count) throw notFound('Address');
      return tx.address.findUniqueOrThrow({ where: { id } });
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', { schema: uuid }) id: string) {
    const { count } = await this.prisma.address.deleteMany({
      where: { id, userId: user.id },
    });
    if (!count) throw notFound('Address');
  }
}
