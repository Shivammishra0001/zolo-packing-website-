import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { PermissionsGuard, RequirePermission } from '../auth/permissions.js';
import { notFound } from '../common/errors.js';
import { cursorQuery, decodeCursor, encodeCursor } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { OrdersService, STAFF_TRANSITIONS, type StaffOrderStatus } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const uuid = z.uuid();
const STATUSES = [
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'CONFIRMED',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'EXPIRED',
] as const;
const listQuery = z.object({
  ...cursorQuery,
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(120).optional(),
});
const statusBody = z.object({
  status: z.enum(Object.keys(STAFF_TRANSITIONS) as [StaffOrderStatus, ...StaffOrderStatus[]]),
  note: z.string().trim().max(500).optional(),
});

@Controller('admin/orders')
@UseGuards(PermissionsGuard)
export class AdminOrdersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
  ) {}

  @Get()
  @RequirePermission('orders.view')
  async list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    const and: Prisma.OrderWhereInput[] = [];
    if (query.status) and.push({ status: query.status });
    if (query.q) {
      and.push({
        OR: [
          { number: { contains: query.q, mode: 'insensitive' } },
          { user: { name: { contains: query.q, mode: 'insensitive' } } },
          { user: { email: { contains: query.q, mode: 'insensitive' } } },
        ],
      });
    }
    const after = decodeCursor<[string, string]>(query.cursor);
    if (after) {
      const at = new Date(after[0]);
      and.push({ OR: [{ placedAt: { lt: at } }, { placedAt: at, id: { lt: after[1] } }] });
    }
    const rows = await this.prisma.order.findMany({
      where: { AND: and },
      orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      select: {
        id: true,
        number: true,
        status: true,
        totalMinor: true,
        placedAt: true,
        quoteVersionId: true,
        user: { select: { id: true, name: true, accountType: true } },
        _count: { select: { items: true } },
      },
    });
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(({ _count, quoteVersionId, ...o }) => ({
        ...o,
        itemCount: _count.items,
        fromQuote: !!quoteVersionId,
      })),
      nextCursor: rows.length > query.limit && last ? encodeCursor([last.placedAt.toISOString(), last.id]) : null,
    };
  }

  @Get(':id')
  @RequirePermission('orders.view')
  async get(@Param('id', { schema: uuid }) id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        ...OrdersService.detailInclude,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            accountType: true,
            membership: { select: { organisation: { select: { name: true, gstin: true } } } },
          },
        },
        quoteVersion: { select: { version: true, rfq: { select: { id: true, number: true } } } },
      },
    });
    if (!order) throw notFound('Order');
    return { ...order, allowedTransitions: allowedFrom(order.status) };
  }

  @Post(':id/status')
  @HttpCode(200)
  @RequirePermission('orders.manage')
  async setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: statusBody }) body: z.infer<typeof statusBody>,
  ) {
    await this.orders.staffTransition(id, body.status, user.id, body.note);
    return this.get(id);
  }
}

/** Which statuses staff can move an order to from where it is now. */
function allowedFrom(status: string) {
  return (Object.entries(STAFF_TRANSITIONS) as [StaffOrderStatus, readonly string[]][])
    .filter(([, from]) => from.includes(status))
    .map(([to]) => to);
}
