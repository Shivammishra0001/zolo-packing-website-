import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, PasswordHasher } from '@nestjs/authentication';
import { z } from 'zod';
import { normalizeIndianMobile } from '../addresses/india.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PermissionsGuard, RequirePermission, STAFF_ROLES } from '../auth/permissions.js';
import { AppError, conflict, isUniqueViolation, notFound } from '../common/errors.js';
import { cursorQuery, decodeCursor, encodeCursor } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const uuid = z.uuid();
const customerQuery = z.object({
  ...cursorQuery,
  q: z.string().trim().max(120).optional(),
  type: z.enum(['PERSONAL', 'BUSINESS']).optional(),
});
const auditQuery = z.object({
  ...cursorQuery,
  entity: z.string().max(40).optional(),
  entityId: z.string().max(60).optional(),
});
const createStaffBody = z.object({
  name: z.string().trim().min(1).max(120),
  email: z
    .email()
    .max(254)
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .max(20)
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      const n = normalizeIndianMobile(v);
      if (!n) ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit Indian mobile number' });
      return n ?? v;
    }),
  role: z.enum(STAFF_ROLES),
  password: z.string().min(12, 'Staff passwords must be at least 12 characters').max(200),
});
const updateStaffBody = z
  .object({ role: z.enum(STAFF_ROLES).optional(), isActive: z.boolean().optional() })
  .refine((v) => v.role !== undefined || v.isActive !== undefined, 'Nothing to change');

const keyset = (cursor: string | undefined, field: 'createdAt' | 'at') => {
  const after = decodeCursor<[string, string]>(cursor);
  if (!after) return undefined;
  const at = new Date(after[0]);
  return { OR: [{ [field]: { lt: at } }, { [field]: at, id: { lt: after[1] } }] };
};

/** Customers (read-only), staff accounts and the audit trail. */
@Controller('admin')
@UseGuards(PermissionsGuard)
export class AdminPeopleController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
  ) {}

  // ───────────── Customers ─────────────

  @Get('customers')
  @RequirePermission('customers.view')
  async customers(@Query({ schema: customerQuery }) query: z.infer<typeof customerQuery>) {
    const and: Prisma.UserWhereInput[] = [{ role: 'CUSTOMER' }];
    if (query.type) and.push({ accountType: query.type });
    if (query.q) {
      and.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { email: { contains: query.q, mode: 'insensitive' } },
          { phone: { contains: query.q } },
          { membership: { organisation: { name: { contains: query.q, mode: 'insensitive' } } } },
          { membership: { organisation: { gstin: { contains: query.q.toUpperCase() } } } },
        ],
      });
    }
    const after = keyset(query.cursor, 'createdAt');
    if (after) and.push(after);
    const rows = await this.prisma.user.findMany({
      where: { AND: and },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        accountType: true,
        isActive: true,
        createdAt: true,
        membership: { select: { organisation: { select: { name: true, gstin: true } } } },
        _count: { select: { orders: true, rfqs: true } },
      },
    });
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(({ _count, membership, ...u }) => ({
        ...u,
        organisation: membership?.organisation ?? null,
        orderCount: _count.orders,
        rfqCount: _count.rfqs,
      })),
      nextCursor: rows.length > query.limit && last ? encodeCursor([last.createdAt.toISOString(), last.id]) : null,
    };
  }

  @Get('customers/:id')
  @RequirePermission('customers.view')
  async customer(@Param('id', { schema: uuid }) id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, role: 'CUSTOMER' },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        accountType: true,
        isActive: true,
        createdAt: true,
        membership: { select: { role: true, organisation: true } },
        addresses: { orderBy: { createdAt: 'desc' } },
        orders: {
          orderBy: { placedAt: 'desc' },
          take: 20,
          select: { id: true, number: true, status: true, totalMinor: true, placedAt: true },
        },
        rfqs: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { id: true, number: true, title: true, status: true, createdAt: true },
        },
      },
    });
    if (!user) throw notFound('Customer');
    return user;
  }

  // ───────────── Staff ─────────────

  @Get('staff')
  @RequirePermission('staff.manage')
  async staff() {
    const items = await this.prisma.user.findMany({
      where: { role: { not: 'CUSTOMER' } },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, createdAt: true },
    });
    return { items };
  }

  /** Staff accounts are created here only, never through public sign-up. The admin shares the password in person. */
  @Post('staff')
  @RequirePermission('staff.manage')
  async createStaff(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createStaffBody }) body: z.infer<typeof createStaffBody>,
  ) {
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            name: body.name,
            email: body.email,
            phone: body.phone,
            role: body.role,
            passwordHash: await this.hasher.hash(body.password),
          },
          select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, createdAt: true },
        });
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'staff.create',
            entity: 'User',
            entityId: created.id,
            data: { role: body.role },
          },
          tx,
        );
        return created;
      });
      return user;
    } catch (error) {
      if (isUniqueViolation(error))
        throw conflict('ACCOUNT_EXISTS', 'An account with this email or mobile already exists');
      throw error;
    }
  }

  /**
   * Changes a staff member's role or turns their access off. Nobody can change their own access, and the
   * last active admin can't be removed, so the portal can never be locked out. Turning access off ends
   * their sessions at once.
   */
  @Patch('staff/:id')
  @RequirePermission('staff.manage')
  async updateStaff(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: updateStaffBody }) body: z.infer<typeof updateStaffBody>,
  ) {
    if (id === actor.id) {
      throw new AppError(HttpStatus.FORBIDDEN, 'CANNOT_CHANGE_SELF', "You can't change your own role or access");
    }
    return this.prisma.$transaction(async (tx) => {
      // Serialise admin changes so two admins can't remove each other at the same time.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('staff-admins'))`;
      const target = await tx.user.findFirst({ where: { id, role: { not: 'CUSTOMER' } } });
      if (!target) throw notFound('Staff member');
      const losesAdmin =
        target.role === 'ADMIN' && target.isActive && ((body.role && body.role !== 'ADMIN') || body.isActive === false);
      if (losesAdmin) {
        const admins = await tx.user.count({ where: { role: 'ADMIN', isActive: true } });
        if (admins <= 1) throw conflict('LAST_ADMIN', 'Keep at least one active admin');
      }
      const updated = await tx.user.update({
        where: { id },
        data: body,
        select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, createdAt: true },
      });
      if (body.isActive === false) await tx.refreshToken.deleteMany({ where: { userId: id } });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'staff.update',
          entity: 'User',
          entityId: id,
          data: { from: { role: target.role, isActive: target.isActive }, to: body },
        },
        tx,
      );
      return updated;
    });
  }

  // ───────────── Audit ─────────────

  @Get('audit')
  @RequirePermission('audit.view')
  async auditLog(@Query({ schema: auditQuery }) query: z.infer<typeof auditQuery>) {
    const and: Prisma.AuditLogWhereInput[] = [];
    if (query.entity) and.push({ entity: query.entity });
    if (query.entityId) and.push({ entityId: query.entityId });
    const after = keyset(query.cursor, 'at');
    if (after) and.push(after);
    const rows = await this.prisma.auditLog.findMany({
      where: { AND: and },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: { actor: { select: { id: true, name: true, role: true } } },
    });
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > query.limit && last ? encodeCursor([last.at.toISOString(), last.id]) : null,
    };
  }
}
