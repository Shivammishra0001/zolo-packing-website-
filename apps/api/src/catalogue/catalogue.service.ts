import { Injectable } from '@nestjs/common';
import { notFound } from '../common/errors.js';
import { decodeCursor, encodeCursor, type Page } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ProductListQuery } from './catalogue.schemas.js';

const listSelect = {
  id: true,
  slug: true,
  name: true,
  material: true,
  images: true,
  customizable: true,
  priceFromMinor: true,
  createdAt: true,
  category: { select: { slug: true, name: true } },
  skus: {
    where: { isActive: true },
    select: { moq: true, stock: { select: { onHand: true, reserved: true } } },
  },
} satisfies Prisma.ProductSelect;

type ListRow = Prisma.ProductGetPayload<{ select: typeof listSelect }>;

/** Units one order can get: an order ships from a single warehouse, so this is the best warehouse's free stock. */
export const available = (stock: { onHand: number; reserved: number }[]) =>
  stock.reduce((best, s) => Math.max(best, s.onHand - s.reserved), 0);

function toListItem(row: ListRow) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    material: row.material,
    image: row.images[0] ?? null,
    customizable: row.customizable,
    category: row.category,
    priceFromMinor: row.priceFromMinor,
    moqFrom: row.skus.length ? Math.min(...row.skus.map((s) => s.moq)) : null,
    inStock: row.skus.some((s) => available(s.stock) >= s.moq),
  };
}

export type ProductListItem = ReturnType<typeof toListItem>;

@Injectable()
export class CatalogueService {
  constructor(private readonly prisma: PrismaService) {}

  async listProducts(query: ProductListQuery): Promise<Page<ProductListItem> & { total: number }> {
    const where: Prisma.ProductWhereInput = { status: 'ACTIVE' };
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { description: { contains: query.q, mode: 'insensitive' } },
        {
          skus: { some: { code: { contains: query.q, mode: 'insensitive' } } },
        },
      ];
    }
    if (query.category)
      where.category = {
        OR: [{ slug: query.category }, { parent: { slug: query.category } }],
      };
    if (query.material) where.material = { equals: query.material, mode: 'insensitive' };
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      where.priceFromMinor = { gte: query.minPrice, lte: query.maxPrice };
    }

    // Keyset pagination: order by (sort key, id); the cursor holds the last row's pair.
    const { orderBy, key } = sortSpec(query.sort);
    const after = decodeCursor<[string | number, string]>(query.cursor);
    const pageWhere: Prisma.ProductWhereInput = after ? { AND: [where, afterCursor(query.sort, after)] } : where;

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where: pageWhere,
        orderBy,
        take: query.limit + 1,
        select: listSelect,
      }),
      this.prisma.product.count({ where }),
    ]);
    const hasMore = rows.length > query.limit;
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(toListItem),
      total,
      nextCursor: hasMore && last ? encodeCursor([key(last), last.id]) : null,
    };
  }

  async getProduct(slug: string) {
    const product = await this.prisma.product.findFirst({
      where: { slug, status: 'ACTIVE' },
      include: {
        category: { select: { slug: true, name: true } },
        skus: {
          where: { isActive: true },
          orderBy: { basePriceMinor: 'asc' },
          include: {
            tiers: { orderBy: { minQty: 'asc' } },
            stock: { select: { onHand: true, reserved: true } },
          },
        },
      },
    });
    if (!product) throw notFound('Product');
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      material: product.material,
      images: product.images,
      customizable: product.customizable,
      category: product.category,
      priceFromMinor: product.priceFromMinor,
      skus: product.skus.map((sku) => ({
        id: sku.id,
        code: sku.code,
        label: sku.label,
        dimensionsMm: sku.lengthMm ? { length: sku.lengthMm, width: sku.widthMm, height: sku.heightMm } : null,
        ply: sku.ply,
        gsm: sku.gsm,
        color: sku.color,
        moq: sku.moq,
        packSize: sku.packSize,
        basePriceMinor: sku.basePriceMinor,
        gstRateBps: sku.gstRateBps,
        tiers: sku.tiers.map((t) => ({
          minQty: t.minQty,
          unitPriceMinor: t.unitPriceMinor,
        })),
        available: available(sku.stock),
      })),
    };
  }

  listCategories() {
    return this.prisma.category.findMany({
      where: { parentId: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        slug: true,
        name: true,
        children: {
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { slug: true, name: true },
        },
        _count: { select: { products: { where: { status: 'ACTIVE' } } } },
      },
    });
  }

  /** Recomputes a product's "from" price after its SKUs or tiers change. */
  async refreshPriceFrom(productId: string, tx: Prisma.TransactionClient = this.prisma) {
    const skus = await tx.sku.findMany({
      where: { productId, isActive: true },
      select: {
        basePriceMinor: true,
        tiers: { select: { unitPriceMinor: true } },
      },
    });
    const prices = skus.flatMap((s) => [s.basePriceMinor, ...s.tiers.map((t) => t.unitPriceMinor)]);
    await tx.product.update({
      where: { id: productId },
      data: { priceFromMinor: prices.length ? Math.min(...prices) : null },
    });
  }
}

function sortSpec(sort: ProductListQuery['sort']): {
  orderBy: Prisma.ProductOrderByWithRelationInput[];
  key: (row: ListRow) => string | number;
} {
  switch (sort) {
    case 'price_asc':
      return {
        orderBy: [{ priceFromMinor: 'asc' }, { id: 'asc' }],
        key: (r) => r.priceFromMinor ?? 0,
      };
    case 'price_desc':
      return {
        orderBy: [{ priceFromMinor: 'desc' }, { id: 'desc' }],
        key: (r) => r.priceFromMinor ?? 0,
      };
    case 'name':
      return { orderBy: [{ name: 'asc' }, { id: 'asc' }], key: (r) => r.name };
    default:
      return {
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        key: (r) => r.createdAt.toISOString(),
      };
  }
}

function afterCursor(sort: ProductListQuery['sort'], [value, id]: [string | number, string]): Prisma.ProductWhereInput {
  switch (sort) {
    case 'price_asc':
      return {
        OR: [{ priceFromMinor: { gt: Number(value) } }, { priceFromMinor: Number(value), id: { gt: id } }],
      };
    case 'price_desc':
      return {
        OR: [{ priceFromMinor: { lt: Number(value) } }, { priceFromMinor: Number(value), id: { lt: id } }],
      };
    case 'name':
      return {
        OR: [{ name: { gt: String(value) } }, { name: String(value), id: { gt: id } }],
      };
    default: {
      const at = new Date(String(value));
      return {
        OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: id } }],
      };
    }
  }
}
