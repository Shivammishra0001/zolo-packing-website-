import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { conflict, isUniqueViolation, notFound, unprocessable } from '../common/errors.js';
import { decodeCursor, encodeCursor } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { productBody, productPatch, skuBody, skuPatch, stockBody } from './admin-catalogue.schemas.js';

type ProductInput = z.infer<typeof productBody>;
type ProductPatch = z.infer<typeof productPatch>;
type SkuInput = z.infer<typeof skuBody>;
type SkuPatch = z.infer<typeof skuPatch>;
type StockInput = z.infer<typeof stockBody>;

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100) || 'product';

const productDetail = {
  category: { select: { id: true, slug: true, name: true } },
  skus: {
    orderBy: { code: 'asc' },
    include: {
      tiers: { orderBy: { minQty: 'asc' } },
      stock: { include: { warehouse: { select: { id: true, code: true, name: true } } } },
    },
  },
} satisfies Prisma.ProductInclude;

/** Catalogue and stock management for staff. Every change is audited; prices stay integer paise. */
@Injectable()
export class AdminCatalogueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogue: CatalogueService,
    private readonly audit: AuditService,
  ) {}

  async list(query: { q?: string; status?: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'; limit: number; cursor?: string }) {
    const and: Prisma.ProductWhereInput[] = [];
    if (query.status) and.push({ status: query.status });
    if (query.q) {
      and.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { slug: { contains: query.q.toLowerCase() } },
          { skus: { some: { code: { contains: query.q.toUpperCase() } } } },
        ],
      });
    }
    const after = decodeCursor<[string, string]>(query.cursor);
    if (after) {
      const at = new Date(after[0]);
      and.push({ OR: [{ updatedAt: { lt: at } }, { updatedAt: at, id: { lt: after[1] } }] });
    }
    const rows = await this.prisma.product.findMany({
      where: { AND: and },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      select: {
        id: true,
        slug: true,
        name: true,
        status: true,
        images: true,
        priceFromMinor: true,
        updatedAt: true,
        category: { select: { name: true } },
        skus: { select: { isActive: true, moq: true, stock: { select: { onHand: true, reserved: true } } } },
      },
    });
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(({ skus, images, ...p }) => ({
        ...p,
        image: images[0] ?? null,
        skuCount: skus.length,
        activeSkuCount: skus.filter((s) => s.isActive).length,
        onHand: skus.reduce((sum, s) => sum + s.stock.reduce((a, l) => a + l.onHand, 0), 0),
        reserved: skus.reduce((sum, s) => sum + s.stock.reduce((a, l) => a + l.reserved, 0), 0),
      })),
      nextCursor: rows.length > query.limit && last ? encodeCursor([last.updatedAt.toISOString(), last.id]) : null,
    };
  }

  async get(id: string) {
    const product = await this.prisma.product.findUnique({ where: { id }, include: productDetail });
    if (!product) throw notFound('Product');
    return {
      ...product,
      skus: product.skus.map((s) => ({
        ...s,
        stock: s.stock.map((l) => ({ ...l, available: l.onHand - l.reserved })),
      })),
    };
  }

  async create(actorId: string, input: ProductInput) {
    if (input.status === 'ACTIVE') {
      throw unprocessable('NO_ACTIVE_SKU', 'Add at least one active size before publishing the product');
    }
    const id = await this.write(async (tx) => {
      const product = await tx.product.create({ data: { ...input, slug: input.slug ?? slugify(input.name) } });
      await this.audit.record(
        { actorId, action: 'product.create', entity: 'Product', entityId: product.id, data: input },
        tx,
      );
      return product.id;
    });
    return this.get(id);
  }

  async update(actorId: string, id: string, patch: ProductPatch) {
    await this.write(async (tx) => {
      const before = await tx.product.findUnique({ where: { id } });
      if (!before) throw notFound('Product');
      if (patch.status === 'ACTIVE' && before.status !== 'ACTIVE') {
        const active = await tx.sku.count({ where: { productId: id, isActive: true } });
        if (!active) throw unprocessable('NO_ACTIVE_SKU', 'Add at least one active size before publishing the product');
      }
      await tx.product.update({ where: { id }, data: patch });
      await this.audit.record({ actorId, action: 'product.update', entity: 'Product', entityId: id, data: patch }, tx);
    });
    return this.get(id);
  }

  async addSku(actorId: string, productId: string, input: SkuInput) {
    const { tiers, ...sku } = input;
    await this.write(async (tx) => {
      const exists = await tx.product.count({ where: { id: productId } });
      if (!exists) throw notFound('Product');
      const created = await tx.sku.create({ data: { ...sku, productId, tiers: { create: tiers } } });
      await this.catalogue.refreshPriceFrom(productId, tx);
      await this.audit.record({ actorId, action: 'sku.create', entity: 'Sku', entityId: created.id, data: input }, tx);
    });
    return this.get(productId);
  }

  async updateSku(actorId: string, skuId: string, patch: SkuPatch) {
    const { tiers, ...fields } = patch;
    const productId = await this.write(async (tx) => {
      const before = await tx.sku.findUnique({ where: { id: skuId }, include: { tiers: true } });
      if (!before) throw notFound('Size');
      await tx.sku.update({ where: { id: skuId }, data: fields });
      if (tiers) {
        await tx.priceTier.deleteMany({ where: { skuId } });
        if (tiers.length) await tx.priceTier.createMany({ data: tiers.map((t) => ({ ...t, skuId })) });
      }
      if (fields.isActive === false) {
        // A live product must keep at least one size customers can buy.
        const product = await tx.product.findUniqueOrThrow({ where: { id: before.productId } });
        const active = await tx.sku.count({ where: { productId: before.productId, isActive: true } });
        if (product.status === 'ACTIVE' && !active) {
          throw unprocessable('LAST_ACTIVE_SKU', 'Unpublish the product before turning off its last size');
        }
      }
      await this.catalogue.refreshPriceFrom(before.productId, tx);
      await this.audit.record(
        {
          actorId,
          action: 'sku.update',
          entity: 'Sku',
          entityId: skuId,
          data: {
            changes: patch,
            before: {
              basePriceMinor: before.basePriceMinor,
              moq: before.moq,
              isActive: before.isActive,
              tiers: before.tiers.map(({ minQty, unitPriceMinor }) => ({ minQty, unitPriceMinor })),
            },
          },
        },
        tx,
      );
      return before.productId;
    });
    return this.get(productId);
  }

  /**
   * Adds or removes units in one warehouse. One conditional statement, so stock can never go below what
   * is already reserved for unpaid orders, even with orders arriving at the same moment.
   */
  async adjustStock(actorId: string, skuId: string, input: StockInput) {
    const productId = await this.prisma.$transaction(async (tx) => {
      const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { productId: true } });
      if (!sku) throw notFound('Size');
      const warehouse = await tx.warehouse.count({ where: { id: input.warehouseId } });
      if (!warehouse) throw notFound('Warehouse');
      await tx.stockLevel.createMany({ data: [{ skuId, warehouseId: input.warehouseId }], skipDuplicates: true });
      const changed = await tx.$executeRaw`
        UPDATE "StockLevel" SET "onHand" = "onHand" + ${input.delta}
        WHERE "skuId" = ${skuId}::uuid AND "warehouseId" = ${input.warehouseId}::uuid
          AND "onHand" + ${input.delta} >= "reserved"`;
      if (changed !== 1) {
        throw conflict(
          'STOCK_BELOW_RESERVED',
          "You can't remove units that are held for unpaid orders or that aren't there",
        );
      }
      await this.audit.record({ actorId, action: 'stock.adjust', entity: 'Sku', entityId: skuId, data: input }, tx);
      return sku.productId;
    });
    return this.get(productId);
  }

  warehouses() {
    return this.prisma.warehouse.findMany({ orderBy: { code: 'asc' } }).then((items) => ({ items }));
  }

  categories() {
    return this.prisma.category
      .findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, slug: true, name: true } })
      .then((items) => ({ items }));
  }

  /** SKU picker for quotes: active SKUs with price, GST and free stock. */
  async searchSkus(q: string) {
    const rows = await this.prisma.sku.findMany({
      where: {
        isActive: true,
        OR: [
          { code: { contains: q.toUpperCase() } },
          { label: { contains: q, mode: 'insensitive' } },
          { product: { name: { contains: q, mode: 'insensitive' } } },
        ],
      },
      take: 20,
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        label: true,
        moq: true,
        basePriceMinor: true,
        gstRateBps: true,
        product: { select: { name: true, status: true } },
        tiers: { orderBy: { minQty: 'asc' }, select: { minQty: true, unitPriceMinor: true } },
        stock: { select: { onHand: true, reserved: true } },
      },
    });
    return {
      items: rows.map(({ stock, ...s }) => ({
        ...s,
        available: stock.reduce((m, l) => Math.max(m, l.onHand - l.reserved), 0),
      })),
    };
  }

  private async write<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    try {
      return await this.prisma.$transaction(fn);
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('ALREADY_EXISTS', 'That slug or SKU code is already in use');
      if ((error as { code?: string }).code === 'P2003')
        throw unprocessable('INVALID_REFERENCE', 'The category does not exist');
      throw error;
    }
  }
}
