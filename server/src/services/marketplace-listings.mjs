// Zolo Marketplace — micro-business listings (docs/MARKETPLACE.md).
//
// Not to be confused with services/marketplace.mjs, which matches RFQs to
// packaging SUPPLIERS. This file is the consumer-facing directory of small
// businesses that came through a Marketplace application.
//
// Rules this module enforces:
//   * A listing is created by staff, only from an application whose owner gave
//     listing consent, and only one listing per application.
//   * Public reads see PUBLISHED listings only (anything else → 404) and never
//     a name, phone, email or address of the person behind the business.
//   * Publishing re-checks consent and needs at least one product photo, so a
//     public card is never an empty image frame.
//   * Every number in stats() is a live count. Nothing is estimated.
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { badRequest, conflict, notFound } from "../lib/http.mjs";
import { put, getUrl, remove } from "../lib/storage.mjs";
import { recordEvent } from "./events.mjs";
import { PRODUCT_CATEGORIES, imageMagic } from "./startup-hand.mjs";

const CATEGORY_KEYS = PRODUCT_CATEGORIES.map((c) => c.key);
const SUPPORTED_STATUSES = ["SUPPORT_PLAN_CREATED", "ACTIVE_PARTICIPANT", "COMPLETED"];
const MAX_PRODUCTS = 24;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const PAGE_SIZE = 12;

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

const activeProducts = { where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] };

function shapeCard(b) {
  const cover = b.products?.[0];
  return {
    slug: b.slug, name: b.name, category: b.category, city: b.city, state: b.state,
    description: b.description, womenLed: b.womenLed, verified: Boolean(b.verifiedAt),
    coverImageUrl: cover ? getUrl(cover.imageKey) : null,
    productCount: b._count?.products ?? b.products?.length ?? 0,
  };
}

const shapeProduct = (p) => ({ id: p.id, name: p.name, description: p.description, priceMinor: p.priceMinor, imageUrl: getUrl(p.imageKey) });

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.enum(CATEGORY_KEYS).optional(),
  state: z.string().trim().max(60).optional(),
  verified: z.enum(["1", "true"]).optional(),
  womenLed: z.enum(["1", "true"]).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export async function listBusinesses(query) {
  const v = listQuery.parse(query ?? {});
  const where = { status: "PUBLISHED" };
  if (v.category) where.category = v.category;
  if (v.state) where.state = v.state;
  if (v.verified) where.verifiedAt = { not: null };
  if (v.womenLed) where.womenLed = true;
  if (v.q) {
    where.OR = [
      { name: { contains: v.q, mode: "insensitive" } },
      { description: { contains: v.q, mode: "insensitive" } },
      { city: { contains: v.q, mode: "insensitive" } },
      { products: { some: { isActive: true, name: { contains: v.q, mode: "insensitive" } } } },
    ];
  }
  const published = { status: "PUBLISHED" };
  const [rows, total, byCategory, byState] = await Promise.all([
    prisma.marketplaceBusiness.findMany({
      where, orderBy: [{ verifiedAt: { sort: "desc", nulls: "last" } }, { publishedAt: "desc" }],
      skip: (v.page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      include: { products: { ...activeProducts, take: 1 }, _count: { select: { products: { where: { isActive: true } } } } },
    }),
    prisma.marketplaceBusiness.count({ where }),
    prisma.marketplaceBusiness.groupBy({ by: ["category"], where: published, _count: { _all: true } }),
    prisma.marketplaceBusiness.groupBy({ by: ["state"], where: published, _count: { _all: true }, orderBy: { state: "asc" } }),
  ]);
  return {
    businesses: rows.map(shapeCard), total, page: v.page, pageSize: PAGE_SIZE,
    facets: {
      categories: byCategory.map((c) => ({ key: c.category, count: c._count._all })),
      states: byState.map((s) => ({ state: s.state, count: s._count._all })),
    },
  };
}

export async function getBusiness(slug) {
  const b = await prisma.marketplaceBusiness.findFirst({ where: { slug: String(slug ?? ""), status: "PUBLISHED" }, include: { products: activeProducts } });
  if (!b) return null;
  return { ...shapeCard({ ...b, _count: { products: b.products.length } }), products: b.products.map(shapeProduct), listedSince: b.publishedAt };
}

/** Live counts for the impact strip. Definitions are shown on the page. */
export async function stats() {
  const [registeredBusinesses, womenLed, productsListed, businessesSupported] = await Promise.all([
    prisma.marketplaceBusiness.count({ where: { status: "PUBLISHED" } }),
    prisma.marketplaceBusiness.count({ where: { status: "PUBLISHED", womenLed: true } }),
    prisma.marketplaceProduct.count({ where: { isActive: true, business: { status: "PUBLISHED" } } }),
    prisma.entrepreneurApplication.count({ where: { status: { in: SUPPORTED_STATUSES } } }),
  ]);
  return { registeredBusinesses, womenLed, productsListed, businessesSupported, asOf: new Date().toISOString() };
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const adminInclude = {
  products: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
  application: { select: { id: true, applicationNumber: true, status: true, fullName: true, listingConsentAt: true } },
};

function shapeAdmin(b) {
  return {
    id: b.id, slug: b.slug, name: b.name, category: b.category, city: b.city, state: b.state, description: b.description,
    womenLed: b.womenLed, status: b.status, verified: Boolean(b.verifiedAt), verifiedAt: b.verifiedAt, publishedAt: b.publishedAt,
    createdAt: b.createdAt, updatedAt: b.updatedAt,
    consent: Boolean(b.application?.listingConsentAt),
    application: b.application ? { id: b.application.id, applicationNumber: b.application.applicationNumber, status: b.application.status, applicantName: b.application.fullName } : null,
    products: (b.products ?? []).map((p) => ({ ...shapeProduct(p), isActive: p.isActive, sortOrder: p.sortOrder })),
  };
}

export async function adminList({ status } = {}) {
  const where = status && status !== "all" ? { status } : {};
  const [rows, eligible] = await Promise.all([
    prisma.marketplaceBusiness.findMany({ where, orderBy: { updatedAt: "desc" }, take: 200, include: adminInclude }),
    // Applications whose owner consented and that have no listing yet.
    prisma.entrepreneurApplication.findMany({
      where: { listingConsentAt: { not: null }, listing: null, status: { notIn: ["REJECTED", "WITHDRAWN"] } },
      orderBy: { createdAt: "desc" }, take: 100,
      select: { id: true, applicationNumber: true, status: true, fullName: true, businessName: true, productCategory: true, cityOrVillage: true, state: true, womenLed: true, createdAt: true },
    }),
  ]);
  return { businesses: rows.map(shapeAdmin), eligibleApplications: eligible };
}

async function adminGet(id) {
  const b = await prisma.marketplaceBusiness.findUnique({ where: { id }, include: adminInclude });
  if (!b) throw notFound("Listing not found");
  return shapeAdmin(b);
}

const slugify = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "business";

async function uniqueSlug(tx, base) {
  let slug = base;
  for (let n = 2; await tx.marketplaceBusiness.findUnique({ where: { slug }, select: { id: true } }); n++) slug = `${base}-${n}`;
  return slug;
}

const text = (max) => z.string().trim().max(max);
const detailsSchema = z.object({
  name: text(120).min(2, "Enter the business name"),
  category: z.enum(CATEGORY_KEYS, { message: "Choose a category" }),
  city: text(80).min(2, "Enter the city or village"),
  state: text(60).min(2, "Choose the state"),
  description: text(600).optional().nullable().transform((v) => v || null),
});

export async function adminCreate(adminId, body) {
  const applicationId = z.object({ applicationId: z.string().min(1) }).parse(body ?? {}).applicationId;
  const a = await prisma.entrepreneurApplication.findUnique({ where: { id: applicationId }, include: { listing: { select: { id: true } } } });
  if (!a) throw notFound("Application not found");
  if (!a.listingConsentAt) throw conflict("The applicant has not agreed to be listed", "CONSENT_REQUIRED");
  if (["REJECTED", "WITHDRAWN"].includes(a.status)) throw conflict("This application is closed", "APPLICATION_CLOSED");
  if (a.listing) throw conflict("This application already has a listing", "ALREADY_LISTED");
  const v = detailsSchema.parse({
    name: body.name ?? a.businessName ?? "",
    category: body.category ?? (CATEGORY_KEYS.includes(a.productCategory) ? a.productCategory : undefined),
    city: body.city ?? a.cityOrVillage, state: body.state ?? a.state,
    description: body.description ?? a.description,
  });
  const created = await prisma.$transaction(async (tx) => {
    const slug = await uniqueSlug(tx, slugify(`${v.name}-${v.city}`));
    const row = await tx.marketplaceBusiness.create({
      data: { slug, applicationId: a.id, ownerId: a.userId, ...v, womenLed: a.womenLed, createdById: adminId },
    });
    await recordEvent({ eventType: "marketplace.listing.created", actorId: adminId, entityType: "MarketplaceBusiness", entityId: row.id, metadata: { slug, applicationNumber: a.applicationNumber } }, tx);
    return row;
  });
  return adminGet(created.id);
}

export async function adminUpdate(adminId, id, body) {
  const v = detailsSchema.partial().parse(body ?? {});
  const b = await prisma.marketplaceBusiness.findUnique({ where: { id }, select: { id: true } });
  if (!b) throw notFound("Listing not found");
  await prisma.marketplaceBusiness.update({ where: { id }, data: v });
  await recordEvent({ eventType: "marketplace.listing.updated", actorId: adminId, entityType: "MarketplaceBusiness", entityId: id, metadata: { fields: Object.keys(v) } });
  return adminGet(id);
}

export async function adminVerify(adminId, id, body) {
  const verified = z.object({ verified: z.boolean() }).parse(body ?? {}).verified;
  const b = await prisma.marketplaceBusiness.findUnique({ where: { id }, select: { id: true } });
  if (!b) throw notFound("Listing not found");
  await prisma.marketplaceBusiness.update({ where: { id }, data: verified ? { verifiedAt: new Date(), verifiedById: adminId } : { verifiedAt: null, verifiedById: null } });
  await recordEvent({ eventType: verified ? "marketplace.listing.verified" : "marketplace.listing.unverified", actorId: adminId, entityType: "MarketplaceBusiness", entityId: id });
  return adminGet(id);
}

export async function adminSetStatus(adminId, id, body) {
  const status = z.object({ status: z.enum(["DRAFT", "PUBLISHED", "HIDDEN"]) }).parse(body ?? {}).status;
  const b = await prisma.marketplaceBusiness.findUnique({
    where: { id },
    include: { application: { select: { listingConsentAt: true } }, _count: { select: { products: { where: { isActive: true } } } } },
  });
  if (!b) throw notFound("Listing not found");
  if (status === "PUBLISHED") {
    if (!b.application?.listingConsentAt) throw conflict("The owner has withdrawn consent to be listed", "CONSENT_REQUIRED");
    if (b._count.products === 0) throw conflict("Add at least one product photo before publishing", "NO_PRODUCTS");
  }
  await prisma.marketplaceBusiness.update({ where: { id }, data: { status, publishedAt: status === "PUBLISHED" ? (b.publishedAt ?? new Date()) : b.publishedAt } });
  await recordEvent({ eventType: "marketplace.listing.status", actorId: adminId, entityType: "MarketplaceBusiness", entityId: id, metadata: { from: b.status, to: status } });
  return adminGet(id);
}

const productSchema = z.object({
  name: text(120).min(2, "Enter the product name"),
  description: text(400).optional().nullable().transform((v) => v || null),
  priceMinor: z.number().int().min(0).max(100_000_000).optional().nullable(),
});
const imageSchema = z.object({ fileName: z.string().min(1).max(200), mime: z.enum(["image/jpeg", "image/png", "image/webp"]), dataBase64: z.string().min(1) });

export async function adminAddProduct(adminId, businessId, body) {
  const v = productSchema.parse(body ?? {});
  const img = imageSchema.parse(body ?? {});
  const b = await prisma.marketplaceBusiness.findUnique({ where: { id: businessId }, include: { _count: { select: { products: true } } } });
  if (!b) throw notFound("Listing not found");
  if (b._count.products >= MAX_PRODUCTS) throw badRequest(`At most ${MAX_PRODUCTS} products per business`, "TOO_MANY_PRODUCTS");
  const buffer = Buffer.from(img.dataBase64, "base64");
  if (buffer.length === 0) throw badRequest("Image is empty", "EMPTY_FILE");
  if (buffer.length > MAX_IMAGE_BYTES) throw badRequest("Image is larger than 10 MB", "FILE_TOO_LARGE");
  if (!imageMagic(img.mime, buffer)) throw badRequest("File content does not match its declared type", "BAD_CONTENT");
  const imageKey = await put({ name: img.fileName, mime: img.mime, buffer });
  const p = await prisma.marketplaceProduct.create({ data: { businessId, ...v, priceMinor: v.priceMinor ?? null, imageKey, sortOrder: b._count.products } });
  await recordEvent({ eventType: "marketplace.product.added", actorId: adminId, entityType: "MarketplaceProduct", entityId: p.id, metadata: { businessId } });
  return adminGet(businessId);
}

export async function adminUpdateProduct(adminId, productId, body) {
  const v = productSchema.partial().extend({ isActive: z.boolean().optional(), sortOrder: z.number().int().min(0).max(1000).optional() }).parse(body ?? {});
  const p = await prisma.marketplaceProduct.findUnique({ where: { id: productId }, select: { id: true, businessId: true } });
  if (!p) throw notFound("Product not found");
  await prisma.marketplaceProduct.update({ where: { id: productId }, data: v });
  await recordEvent({ eventType: "marketplace.product.updated", actorId: adminId, entityType: "MarketplaceProduct", entityId: productId, metadata: { fields: Object.keys(v) } });
  return adminGet(p.businessId);
}

export async function adminDeleteProduct(adminId, productId) {
  const p = await prisma.marketplaceProduct.findUnique({ where: { id: productId } });
  if (!p) throw notFound("Product not found");
  await prisma.marketplaceProduct.delete({ where: { id: productId } });
  await remove(p.imageKey);
  await recordEvent({ eventType: "marketplace.product.deleted", actorId: adminId, entityType: "MarketplaceProduct", entityId: productId, metadata: { businessId: p.businessId } });
  return adminGet(p.businessId);
}
