import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '../auth/auth.types.js';
import { can, PermissionsGuard, RequirePermission } from '../auth/permissions.js';
import type { OrderStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Paid orders that still count as sales (cancelled-after-payment orders are refunds due, not revenue). */
const SOLD: OrderStatus[] = ['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED'];

/**
 * The staff home screen. Every figure is a live query; each section is included only when the signed-in
 * role may see that area, so a catalogue manager never receives revenue numbers.
 */
@Controller('admin/dashboard')
@UseGuards(PermissionsGuard)
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermission('dashboard.view')
  async get(@CurrentUser() user: AuthUser) {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const out: Record<string, unknown> = { generatedAt: new Date() };

    if (can(user.role, 'orders.view')) {
      const [byStatus, sales] = await Promise.all([
        this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.order.aggregate({
          where: { status: { in: SOLD }, placedAt: { gte: since } },
          _sum: { totalMinor: true },
          _count: { _all: true },
        }),
      ]);
      out.orders = {
        byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
        toPack: byStatus.find((r) => r.status === 'CONFIRMED')?._count._all ?? 0,
        toShip: byStatus.find((r) => r.status === 'PACKED')?._count._all ?? 0,
      };
      out.sales30d = { totalMinor: sales._sum.totalMinor ?? 0, orderCount: sales._count._all };
    }

    if (can(user.role, 'catalogue.manage') || can(user.role, 'orders.view')) {
      // SKUs whose best warehouse cannot fill one minimum order (an order ships from one warehouse).
      out.lowStock = await this.prisma.$queryRaw<
        {
          skuId: string;
          code: string;
          label: string;
          productId: string;
          productName: string;
          available: number;
          moq: number;
        }[]
      >`
        SELECT s."id" AS "skuId", s."code", s."label", p."id" AS "productId", p."name" AS "productName",
               COALESCE(MAX(l."onHand" - l."reserved"), 0)::int AS "available", s."moq"
        FROM "Sku" s
        JOIN "Product" p ON p."id" = s."productId" AND p."status" = 'ACTIVE'
        LEFT JOIN "StockLevel" l ON l."skuId" = s."id"
        WHERE s."isActive"
        GROUP BY s."id", p."id"
        HAVING COALESCE(MAX(l."onHand" - l."reserved"), 0) < s."moq"
        ORDER BY "available" ASC, s."code" ASC
        LIMIT 10`;
    }

    if (can(user.role, 'rfqs.view')) {
      const [submitted, quoted] = await Promise.all([
        this.prisma.rfq.count({ where: { status: 'SUBMITTED' } }),
        this.prisma.rfq.count({ where: { status: 'QUOTED' } }),
      ]);
      out.rfqs = { awaitingQuote: submitted, awaitingBuyer: quoted };
    }

    if (can(user.role, 'customers.view')) {
      const [total, newLast30, business] = await Promise.all([
        this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
        this.prisma.user.count({ where: { role: 'CUSTOMER', createdAt: { gte: since } } }),
        this.prisma.user.count({ where: { role: 'CUSTOMER', accountType: 'BUSINESS' } }),
      ]);
      out.customers = { total, newLast30, business };
    }
    return out;
  }
}
