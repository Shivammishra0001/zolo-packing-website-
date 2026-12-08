import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { config } from '../config.js';
import { conflict, notFound, unprocessable } from '../common/errors.js';
import { decodeCursor, encodeCursor } from '../common/pagination.js';
import { gstFor, splitGst } from '../common/pricing.js';
import { referenceNumber } from '../common/reference.js';
import type { Prisma, RfqStatus } from '../generated/prisma/client.js';
import { OrdersService } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type RfqInput = {
  title: string;
  notes: string;
  pincode: string;
  neededBy?: string;
  lines: { description: string; quantity: number; skuId?: string }[];
};

export type QuoteInput = {
  lines: { skuId: string; quantity: number; unitPriceMinor: number }[];
  shippingMinor: number;
  validUntil: string;
  note: string;
};

const quoteInclude = {
  lines: {
    include: {
      sku: {
        select: {
          code: true,
          label: true,
          product: { select: { name: true, slug: true, images: true } },
        },
      },
    },
  },
  order: { select: { id: true, number: true, status: true } },
} satisfies Prisma.QuoteVersionInclude;

const detailInclude = {
  lines: true,
  quotes: { orderBy: { version: 'desc' }, include: quoteInclude },
  organisation: { select: { id: true, name: true, gstin: true } },
} satisfies Prisma.RfqInclude;

type QuoteRow = Prisma.QuoteVersionGetPayload<{ include: typeof quoteInclude }>;

/** Totals for a quote version. GST is shown in total here; the CGST/SGST or IGST split depends on the delivery state. */
function priceQuote(q: QuoteRow, now = new Date()) {
  const lines = q.lines.map((l) => {
    const lineSubtotalMinor = l.unitPriceMinor * l.quantity;
    return {
      id: l.id,
      skuId: l.skuId,
      skuCode: l.sku.code,
      skuLabel: l.sku.label,
      productName: l.sku.product.name,
      productSlug: l.sku.product.slug,
      image: l.sku.product.images[0] ?? null,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      gstRateBps: l.gstRateBps,
      lineSubtotalMinor,
      lineGstMinor: gstFor(lineSubtotalMinor, l.gstRateBps),
    };
  });
  const subtotalMinor = lines.reduce((s, l) => s + l.lineSubtotalMinor, 0);
  const gstMinor = lines.reduce((s, l) => s + l.lineGstMinor, 0);
  return {
    id: q.id,
    version: q.version,
    validUntil: q.validUntil,
    isExpired: q.validUntil <= now,
    note: q.note,
    createdAt: q.createdAt,
    order: q.order,
    lines,
    subtotalMinor,
    gstMinor,
    shippingMinor: q.shippingMinor,
    totalMinor: subtotalMinor + gstMinor + q.shippingMinor,
  };
}

type RfqRow = Prisma.RfqGetPayload<{ include: typeof detailInclude }>;
const present = (rfq: RfqRow) => {
  const { quotes, ...rest } = rfq;
  const priced = quotes.map((q) => priceQuote(q));
  return { ...rest, currentQuote: priced[0] ?? null, previousQuotes: priced.slice(1) };
};

/**
 * B2B requests for quotation. Buyers describe what they need; staff answer with immutable, versioned quotes
 * priced against catalogue SKUs; the buyer accepts the latest unexpired version and it becomes a normal order
 * (same stock hold, payment and fulfilment as checkout).
 */
@Injectable()
export class RfqsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── Buyer side ─────────────

  async create(userId: string, input: RfqInput) {
    const skuIds = [...new Set(input.lines.flatMap((l) => (l.skuId ? [l.skuId] : [])))];
    if (skuIds.length) {
      const found = await this.prisma.sku.count({ where: { id: { in: skuIds }, isActive: true } });
      if (found !== skuIds.length) throw unprocessable('UNKNOWN_SKU', 'One of the products is no longer available');
    }
    const membership = await this.prisma.membership.findUnique({ where: { userId }, select: { organisationId: true } });
    const rfq = await this.prisma.rfq.create({
      data: {
        number: referenceNumber('RFQ'),
        userId,
        organisationId: membership?.organisationId,
        title: input.title,
        notes: input.notes,
        pincode: input.pincode,
        neededBy: input.neededBy ? new Date(input.neededBy) : undefined,
        lines: { create: input.lines },
      },
      include: detailInclude,
    });
    return present(rfq);
  }

  async listMine(userId: string, limit: number, cursor?: string) {
    return this.page({ userId }, limit, cursor);
  }

  /** Someone else's RFQ is "not found". */
  async getMine(userId: string, id: string) {
    const rfq = await this.prisma.rfq.findFirst({ where: { id, userId }, include: detailInclude });
    if (!rfq) throw notFound('Quote request');
    return present(rfq);
  }

  async cancelMine(userId: string, id: string) {
    const rfq = await this.prisma.rfq.findFirst({ where: { id, userId }, select: { id: true } });
    if (!rfq) throw notFound('Quote request');
    const { count } = await this.prisma.rfq.updateMany({
      where: { id, status: { in: ['SUBMITTED', 'QUOTED'] } },
      data: { status: 'CANCELLED' },
    });
    if (!count) throw conflict('NOT_CANCELLABLE', 'This quote request can no longer be withdrawn');
    return this.getMine(userId, id);
  }

  /**
   * Accepts the current quote and places the order at the quoted prices. Retrying returns the same order:
   * the quote version id is the idempotency key.
   */
  async accept(userId: string, rfqId: string, quoteVersionId: string, addressId: string) {
    const rfq = await this.prisma.rfq.findFirst({ where: { id: rfqId, userId }, include: detailInclude });
    if (!rfq) throw notFound('Quote request');
    const current = rfq.quotes[0];
    if (current?.order && current.id === quoteVersionId) {
      return { rfq: present(rfq), order: await this.orders.get(userId, current.order.id) };
    }
    if (rfq.status !== 'QUOTED' || !current) throw conflict('NO_OPEN_QUOTE', 'There is no open quote to accept');
    if (current.id !== quoteVersionId) {
      throw conflict('QUOTE_SUPERSEDED', 'A newer quote has been issued. Please review it before accepting.');
    }
    if (current.validUntil <= new Date())
      throw conflict('QUOTE_EXPIRED', 'This quote has expired. Ask us for a new one.');

    const address = await this.prisma.address.findFirst({ where: { id: addressId, userId } });
    if (!address) throw notFound('Address');
    if (address.pincode !== rfq.pincode) {
      throw unprocessable('QUOTE_PINCODE_MISMATCH', `This quote is priced for delivery to ${rfq.pincode}`, {
        pincode: rfq.pincode,
      });
    }

    const priced = priceQuote(current);
    const split = splitGst(priced.gstMinor, config().SELLER_STATE_CODE, address.stateCode);
    const order = await this.orders.createWithReservation({
      userId,
      idempotencyKey: `quote-${current.id}`,
      quoteVersionId: current.id,
      note: `Placed from quote ${rfq.number} v${current.version}, awaiting payment`,
      priced: {
        address,
        lines: priced.lines,
        subtotalMinor: priced.subtotalMinor,
        ...split,
        shippingMinor: priced.shippingMinor,
        totalMinor: priced.totalMinor,
      },
    });
    await this.prisma.rfq.updateMany({ where: { id: rfq.id, status: 'QUOTED' }, data: { status: 'ACCEPTED' } });
    return { rfq: await this.getMine(userId, rfq.id), order };
  }

  // ───────────── Staff side ─────────────

  async list(filter: { status?: RfqStatus }, limit: number, cursor?: string) {
    return this.page(filter.status ? { status: filter.status } : {}, limit, cursor);
  }

  async get(id: string) {
    const rfq = await this.prisma.rfq.findUnique({
      where: { id },
      include: {
        ...detailInclude,
        user: { select: { id: true, name: true, email: true, phone: true, accountType: true } },
      },
    });
    if (!rfq) throw notFound('Quote request');
    return present(rfq);
  }

  /** Issues a new quote version. Earlier versions stay as they were, so the buyer can see what changed. */
  async issueQuote(rfqId: string, actorId: string, input: QuoteInput) {
    const validUntil = new Date(input.validUntil);
    const now = Date.now();
    if (!(validUntil.getTime() > now))
      throw unprocessable('INVALID_EXPIRY', 'The quote must be valid until a future date');
    if (validUntil.getTime() > now + 90 * 86_400_000) {
      throw unprocessable('INVALID_EXPIRY', 'A quote can be valid for at most 90 days');
    }
    const skuIds = [...new Set(input.lines.map((l) => l.skuId))];
    const skus = await this.prisma.sku.findMany({
      where: { id: { in: skuIds }, isActive: true },
      select: { id: true, gstRateBps: true },
    });
    if (skus.length !== skuIds.length) throw unprocessable('UNKNOWN_SKU', 'Every quoted line must be an active SKU');
    const gst = new Map(skus.map((s) => [s.id, s.gstRateBps]));

    await this.prisma.$transaction(async (tx) => {
      // Lock the RFQ row so two staff quoting at once get consecutive version numbers.
      const [row] = await tx.$queryRaw<{ status: RfqStatus }[]>`
        SELECT "status" FROM "Rfq" WHERE "id" = ${rfqId}::uuid FOR UPDATE`;
      if (!row) throw notFound('Quote request');
      if (row.status !== 'SUBMITTED' && row.status !== 'QUOTED') {
        throw conflict('RFQ_CLOSED', `This request is ${row.status.toLowerCase()} and can't be quoted`);
      }
      const last = await tx.quoteVersion.findFirst({
        where: { rfqId },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const quote = await tx.quoteVersion.create({
        data: {
          rfqId,
          version: (last?.version ?? 0) + 1,
          validUntil,
          note: input.note,
          shippingMinor: input.shippingMinor,
          createdById: actorId,
          lines: {
            create: input.lines.map((l) => ({ ...l, gstRateBps: gst.get(l.skuId)! })),
          },
        },
      });
      await tx.rfq.update({ where: { id: rfqId }, data: { status: 'QUOTED' } });
      await this.audit.record(
        {
          actorId,
          action: 'rfq.quote',
          entity: 'Rfq',
          entityId: rfqId,
          data: { quoteVersionId: quote.id, version: quote.version },
        },
        tx,
      );
    });
    return this.get(rfqId);
  }

  async decline(rfqId: string, actorId: string, reason: string) {
    const { count } = await this.prisma.rfq.updateMany({
      where: { id: rfqId, status: { in: ['SUBMITTED', 'QUOTED'] } },
      data: { status: 'DECLINED', declineReason: reason },
    });
    if (!count) {
      const exists = await this.prisma.rfq.count({ where: { id: rfqId } });
      if (!exists) throw notFound('Quote request');
      throw conflict('RFQ_CLOSED', 'This request is already closed');
    }
    await this.audit.record({ actorId, action: 'rfq.decline', entity: 'Rfq', entityId: rfqId, data: { reason } });
    return this.get(rfqId);
  }

  private async page(where: Prisma.RfqWhereInput, limit: number, cursor?: string) {
    const after = decodeCursor<[string, string]>(cursor);
    if (after) {
      const at = new Date(after[0]);
      where = { AND: [where, { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: after[1] } }] }] };
    }
    const rows = await this.prisma.rfq.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        number: true,
        title: true,
        status: true,
        pincode: true,
        createdAt: true,
        user: { select: { name: true } },
        organisation: { select: { name: true } },
        _count: { select: { lines: true, quotes: true } },
      },
    });
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return {
      items: items.map(({ _count, ...r }) => ({ ...r, lineCount: _count.lines, quoteCount: _count.quotes })),
      nextCursor: rows.length > limit && last ? encodeCursor([last.createdAt.toISOString(), last.id]) : null,
    };
  }
}
