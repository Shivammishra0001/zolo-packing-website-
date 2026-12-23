// Banner management — drafts, atomic publishing, revisions and the public read.
//
// Invariants:
//   * The storefront reads ONLY `Banner.live` (a frozen snapshot with resolved
//     media URLs). Editing a draft, uploading a replacement or a failed
//     processing job never changes what visitors see until "Publish".
//   * Publishing refuses unless every referenced asset is `ready`, and runs in
//     one transaction (row lock → snapshot → revision), so a half-published
//     banner cannot exist.
//   * "Processing / Ready / Scheduled / Expired" are derived, never stored.
//   * A published banner cannot be deleted — unpublish first.
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.mjs";
import { badRequest, conflict, notFound } from "../lib/http.mjs";
import { recordEvent } from "./events.mjs";
import { assetView } from "./banner-media.mjs";
import { LIMITS, PLACEMENTS, PLACEMENT_KEYS, parsePurpose } from "./banner-specs.mjs";

const ASSET_SLOTS = ["desktop", "tablet", "mobile", "poster"];
const ADMIN_LIST_LIMIT = 500;
// Short: a second instance (or a direct DB edit) is never stale for more than a minute.
const PUBLIC_CACHE_MS = 60_000;

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

// Plain text only: control characters and angle brackets are stripped. React
// escapes on render anyway; this keeps stored copy clean for every consumer.
const clean = (v) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim();
const optText = (max) => z.preprocess((v) => (v == null ? null : clean(v) || null), z.string().max(max).nullable()).optional();
const hex = z.preprocess((v) => (v == null || v === "" ? null : String(v).trim()), z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a #RRGGBB colour").nullable()).optional();
const optId = z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().max(64).nullable()).optional();
const optDate = z.preprocess((v) => (v == null || v === "" ? null : v), z.coerce.date().nullable()).optional();

/**
 * Internal route ("/products", "/category/kraft?x=1#top") or an http(s) URL.
 * javascript:, data:, protocol-relative "//evil" and anything with spaces or
 * control characters are refused.
 */
export function safeCtaUrl(value) {
  const v = String(value ?? "").trim();
  if (!v) return null;
  if (v.length > 500 || /[\s\u0000-\u001f<>"'`\\]/.test(v)) return undefined;
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

const ctaUrl = z.preprocess((v) => (v == null || v === "" ? null : v), z.string().nullable()).optional()
  .transform((v, ctx) => {
    if (v == null) return v;
    const safe = safeCtaUrl(v);
    if (!safe) {
      ctx.addIssue({ code: "custom", message: "Use a site path like /products or a full https:// link" });
      return z.NEVER;
    }
    return safe;
  });

const fields = {
  name: z.preprocess((v) => clean(v), z.string().min(1, "Name is required").max(120)),
  placement: z.enum(PLACEMENT_KEYS),
  categoryId: optId,
  mediaType: z.enum(["image", "video"]),
  desktopAssetId: optId,
  tabletAssetId: optId,
  mobileAssetId: optId,
  posterAssetId: optId,
  heading: optText(120),
  description: optText(300),
  ctaLabel: optText(40),
  ctaUrl,
  altText: optText(200),
  textAlign: z.enum(["left", "center", "right"]),
  textColor: hex,
  backgroundColor: hex,
  durationMs: z.coerce.number().int().min(LIMITS.durationMs[0]).max(LIMITS.durationMs[1]),
  startAt: optDate,
  endAt: optDate,
};

const createSchema = z.object({
  ...fields,
  mediaType: fields.mediaType.default("image"),
  textAlign: fields.textAlign.default("left"),
  durationMs: fields.durationMs.default(6000),
}).strict();
const updateSchema = z.object(fields).partial().strict();

const DRAFT_KEYS = Object.keys(fields);

/** Cross-field rules, checked on the MERGED draft so a partial update can't sneak past them. */
async function checkDraft(d) {
  const spec = PLACEMENTS[d.placement];
  if (d.mediaType === "video" && !spec.video) throw badRequest(`${spec.label} accepts images only.`, "VIDEO_NOT_ALLOWED");
  if (d.placement !== "category" && d.categoryId) throw badRequest("Only category banners can target a category.", "CATEGORY_NOT_ALLOWED");
  if (d.categoryId && !(await prisma.category.findUnique({ where: { id: d.categoryId }, select: { id: true } }))) {
    throw badRequest("That category does not exist.", "UNKNOWN_CATEGORY");
  }
  if (d.ctaLabel && !d.ctaUrl) throw badRequest("A button needs a link.", "CTA_URL_REQUIRED");
  if (d.startAt && d.endAt && d.endAt <= d.startAt) throw badRequest("The expiry must be after the start.", "BAD_SCHEDULE");
  if (d.mediaType === "image" && d.posterAssetId) throw badRequest("A poster only applies to video banners.", "POSTER_NOT_ALLOWED");

  const ids = ASSET_SLOTS.map((s) => d[`${s}AssetId`]).filter(Boolean);
  const assets = await prisma.mediaAsset.findMany({ where: { id: { in: ids } } });
  const byId = new Map(assets.map((a) => [a.id, a]));
  for (const slot of ASSET_SLOTS) {
    const id = d[`${slot}AssetId`];
    if (!id) continue;
    const a = byId.get(id);
    if (!a) throw badRequest(`The ${slot} file was not found. Upload it again.`, "UNKNOWN_ASSET");
    const wantKind = slot === "poster" ? "image" : d.mediaType;
    if (a.kind !== wantKind) throw badRequest(`The ${slot} file must be ${wantKind === "image" ? "an image" : "a video"}.`, "WRONG_ASSET_KIND");
    if (a.purpose !== "legacy" && parsePurpose(a.purpose)?.placement !== d.placement) {
      throw badRequest(`The ${slot} file was uploaded for a different placement. Upload it again for ${spec.label}.`, "ASSET_PLACEMENT_MISMATCH");
    }
  }
  return byId;
}

/** Slot placements keep their section's approved copy: text fields don't apply. */
function normalise(d) {
  if (PLACEMENTS[d.placement].text) return d;
  return { ...d, heading: null, description: null, ctaLabel: null, ctaUrl: null, textColor: null, backgroundColor: null };
}

// ---------------------------------------------------------------------------
// Snapshot + derived state
// ---------------------------------------------------------------------------

function mediaFor(asset, posterAsset = null) {
  if (!asset || asset.status !== "ready") return null;
  const v = asset.variants ?? {};
  if (asset.kind === "image") return { kind: "image", ...v.image };
  const poster = posterAsset?.status === "ready" ? posterAsset.variants?.image : v.poster;
  return { kind: "video", ...v.video, poster: poster ?? null };
}

function buildSnapshot(b, byId, version) {
  const get = (slot) => (b[`${slot}AssetId`] ? byId.get(b[`${slot}AssetId`]) : null);
  const poster = get("poster");
  return {
    id: b.id,
    version,
    placement: b.placement,
    categoryId: b.categoryId ?? null,
    mediaType: b.mediaType,
    heading: b.heading ?? null,
    description: b.description ?? null,
    ctaLabel: b.ctaLabel ?? null,
    ctaUrl: b.ctaUrl ?? null,
    altText: b.altText ?? null,
    textAlign: b.textAlign,
    textColor: b.textColor ?? null,
    backgroundColor: b.backgroundColor ?? null,
    durationMs: b.durationMs,
    startAt: b.startAt ? new Date(b.startAt).toISOString() : null,
    endAt: b.endAt ? new Date(b.endAt).toISOString() : null,
    media: {
      desktop: mediaFor(get("desktop"), poster),
      tablet: mediaFor(get("tablet"), poster),
      mobile: mediaFor(get("mobile"), null),
    },
    // Kept so "restore version" can put the draft back exactly.
    assetIds: Object.fromEntries(ASSET_SLOTS.map((s) => [s, b[`${s}AssetId`] ?? null])),
  };
}

const inWindow = (snap, now) =>
  (!snap.startAt || new Date(snap.startAt) <= now) && (!snap.endAt || new Date(snap.endAt) > now);

function mediaState(b, byId) {
  const assets = ASSET_SLOTS.map((s) => b[`${s}AssetId`]).filter(Boolean).map((id) => byId.get(id)).filter(Boolean);
  if (!b.desktopAssetId) return "missing";
  if (assets.some((a) => a.status === "failed")) return "failed";
  if (assets.some((a) => a.status === "queued" || a.status === "processing")) return "processing";
  return "ready";
}

/** The status an admin reads: draft | processing | failed | ready | live | scheduled | expired | archived. */
export function derivedState(b, byId, now = new Date()) {
  if (b.status === "archived") return "archived";
  if (b.status === "published" && b.live) {
    if (b.live.startAt && new Date(b.live.startAt) > now) return "scheduled";
    if (b.live.endAt && new Date(b.live.endAt) <= now) return "expired";
    return "live";
  }
  const m = mediaState(b, byId);
  return m === "missing" ? "draft" : m === "ready" ? "ready" : m;
}

async function loadAssets(banners) {
  const ids = [...new Set(banners.flatMap((b) => ASSET_SLOTS.map((s) => b[`${s}AssetId`]).filter(Boolean)))];
  const assets = ids.length ? await prisma.mediaAsset.findMany({ where: { id: { in: ids } } }) : [];
  return new Map(assets.map((a) => [a.id, a]));
}

async function userNames(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: list } }, select: { id: true, firstName: true, lastName: true } });
  return new Map(users.map((u) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(" ")]));
}

function adminView(b, byId, names, now = new Date()) {
  const asset = (slot) => assetView(b[`${slot}AssetId`] ? byId.get(b[`${slot}AssetId`]) : null);
  return {
    ...Object.fromEntries(DRAFT_KEYS.map((k) => [k, b[k] ?? null])),
    id: b.id,
    status: b.status,
    state: derivedState(b, byId, now),
    mediaState: mediaState(b, byId),
    displayOrder: b.displayOrder,
    version: b.version,
    hasUnpublishedChanges: b.status === "published" && Boolean(b.publishedAt) && b.draftUpdatedAt > b.publishedAt,
    devices: { desktop: Boolean(b.desktopAssetId), tablet: Boolean(b.tabletAssetId), mobile: Boolean(b.mobileAssetId) },
    assets: Object.fromEntries(ASSET_SLOTS.map((s) => [s, asset(s)])),
    live: b.live ?? null,
    publishedAt: b.publishedAt,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    draftUpdatedAt: b.draftUpdatedAt,
    createdBy: b.createdById ? { id: b.createdById, name: names.get(b.createdById) ?? null } : null,
    updatedBy: b.updatedById ? { id: b.updatedById, name: names.get(b.updatedById) ?? null } : null,
  };
}

// ---------------------------------------------------------------------------
// Public read (cached, invalidated on every change that affects visitors)
// ---------------------------------------------------------------------------

let cache = null;
export const invalidateBannerCache = () => { cache = null; };

/** Public projection — no internal ids for assets, no names, no drafts. */
function publicView(s, displayOrder) {
  const { assetIds: _ignored, ...rest } = s;
  return { ...rest, displayOrder };
}

/**
 * Every live banner, grouped by placement. The cache holds all published rows;
 * the schedule is applied per request, so a start/expiry takes effect on time
 * even while the cache is warm.
 */
export async function listLiveBanners(now = new Date()) {
  if (!cache || Date.now() - cache.at > PUBLIC_CACHE_MS) {
    const rows = await prisma.banner.findMany({
      where: { status: "published", deletedAt: null, NOT: { live: { equals: Prisma.DbNull } } },
      orderBy: [{ displayOrder: "asc" }, { publishedAt: "desc" }],
      select: { live: true, displayOrder: true },
    });
    cache = { at: Date.now(), rows };
  }
  const placements = Object.fromEntries(PLACEMENT_KEYS.map((k) => [k, []]));
  for (const { live, displayOrder } of cache.rows) {
    if (!live?.media?.desktop || !placements[live.placement] || !inWindow(live, now)) continue;
    placements[live.placement].push(publicView(live, displayOrder));
  }
  for (const key of PLACEMENT_KEYS) {
    const spec = PLACEMENTS[key];
    // Category: one per category id (plus the all-categories one); the client picks.
    if (key === "category") continue;
    placements[key] = placements[key].slice(0, spec.multi ? spec.maxLive : 1);
  }
  return { placements, generatedAt: now.toISOString() };
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const SORTS = {
  order: [{ placement: "asc" }, { displayOrder: "asc" }, { createdAt: "asc" }],
  updated: [{ updatedAt: "desc" }],
  name: [{ name: "asc" }],
  start: [{ startAt: "asc" }],
  end: [{ endAt: "asc" }],
};

export async function listBanners({ placement, state, mediaType, search, sort } = {}) {
  const where = { deletedAt: null };
  if (PLACEMENT_KEYS.includes(placement)) where.placement = placement;
  if (mediaType === "image" || mediaType === "video") where.mediaType = mediaType;
  if (state === "archived") where.status = "archived";
  else if (state !== "all") where.status = { not: "archived" };
  const q = clean(search).slice(0, 80);
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { heading: { contains: q, mode: "insensitive" } }];
  const rows = await prisma.banner.findMany({ where, orderBy: SORTS[sort] ?? SORTS.order, take: ADMIN_LIST_LIMIT });
  const [byId, names] = await Promise.all([loadAssets(rows), userNames(rows.flatMap((r) => [r.createdById, r.updatedById]))]);
  const now = new Date();
  let items = rows.map((r) => adminView(r, byId, names, now));
  const derived = ["draft", "processing", "failed", "ready", "live", "scheduled", "expired"];
  if (derived.includes(state)) items = items.filter((i) => i.state === state);
  return { items, specs: PLACEMENTS, limits: LIMITS };
}

async function findBanner(id, client = prisma) {
  const b = await client.banner.findFirst({ where: { id: String(id), deletedAt: null } });
  if (!b) throw notFound("Banner not found");
  return b;
}

export async function getBanner(id) {
  const b = await findBanner(id);
  const revisions = await prisma.bannerRevision.findMany({ where: { bannerId: b.id }, orderBy: { version: "desc" }, take: 30 });
  const [byId, names] = await Promise.all([loadAssets([b]), userNames([b.createdById, b.updatedById, ...revisions.map((r) => r.publishedById)])]);
  return {
    ...adminView(b, byId, names),
    revisions: revisions.map((r) => ({
      id: r.id,
      version: r.version,
      createdAt: r.createdAt,
      publishedBy: r.publishedById ? names.get(r.publishedById) ?? null : null,
      thumbUrl: r.snapshot?.media?.desktop?.thumb ?? r.snapshot?.media?.desktop?.poster?.thumb ?? null,
      heading: r.snapshot?.heading ?? null,
      isLive: b.status === "published" && b.version === r.version,
    })),
  };
}

async function nextOrder(placement) {
  const last = await prisma.banner.findFirst({ where: { placement, deletedAt: null }, orderBy: { displayOrder: "desc" }, select: { displayOrder: true } });
  return (last?.displayOrder ?? -1) + 1;
}

export async function createBanner(userId, body) {
  const input = normalise(createSchema.parse(body ?? {}));
  await checkDraft(input);
  const b = await prisma.banner.create({
    data: { ...input, displayOrder: await nextOrder(input.placement), createdById: userId, updatedById: userId, draftUpdatedAt: new Date() },
  });
  await recordEvent({ eventType: "banner.created", actorId: userId, entityType: "Banner", entityId: b.id, metadata: { placement: b.placement, name: b.name } });
  return getBanner(b.id);
}

export async function updateBanner(userId, id, body) {
  const existing = await findBanner(id);
  if (existing.status === "archived") throw conflict("Restore the banner from the archive before editing it.", "ARCHIVED");
  const patch = updateSchema.parse(body ?? {});
  const merged = normalise({ ...Object.fromEntries(DRAFT_KEYS.map((k) => [k, existing[k]])), ...patch });
  await checkDraft(merged);
  const data = Object.fromEntries(DRAFT_KEYS.map((k) => [k, merged[k]]));
  if (merged.placement !== existing.placement) data.displayOrder = await nextOrder(merged.placement);
  // Only the DRAFT changes. A published banner keeps serving `live` until republished.
  await prisma.banner.update({ where: { id: existing.id }, data: { ...data, updatedById: userId, draftUpdatedAt: new Date() } });
  await recordEvent({ eventType: "banner.updated", actorId: userId, entityType: "Banner", entityId: existing.id, metadata: { fields: Object.keys(patch) } });
  return getBanner(existing.id);
}

/** Lock the row for the rest of the transaction so two publishes can't interleave. */
async function lockBanner(tx, id) {
  await tx.$queryRaw`SELECT "id" FROM "Banner" WHERE "id" = ${String(id)} FOR UPDATE`;
  return findBanner(id, tx);
}

export async function publishBanner(userId, id) {
  const result = await prisma.$transaction(async (tx) => {
    const b = await lockBanner(tx, id);
    if (b.status === "archived") throw conflict("Restore the banner from the archive before publishing it.", "ARCHIVED");
    if (!b.desktopAssetId) throw badRequest("Add the desktop media before publishing.", "MEDIA_REQUIRED");
    const byId = await checkDraft(b);
    const state = mediaState(b, byId);
    if (state === "processing") throw conflict("Media is still processing. The current live version stays up until it is ready.", "MEDIA_PROCESSING");
    if (state === "failed") throw conflict("A media file failed to process. Replace it before publishing.", "MEDIA_FAILED");
    // Screen readers need a description unless visible text already says it.
    if (b.mediaType === "image" && !b.altText && !b.heading) throw badRequest("Add alt text describing the image before publishing.", "ALT_REQUIRED");

    const spec = PLACEMENTS[b.placement];
    if (spec.multi && b.status !== "published") {
      const liveCount = await tx.banner.count({ where: { placement: b.placement, status: "published", deletedAt: null, id: { not: b.id } } });
      if (liveCount >= spec.maxLive) throw conflict(`${spec.label} shows at most ${spec.maxLive} banners. Unpublish one first.`, "TOO_MANY_LIVE");
    }
    const last = await tx.bannerRevision.findFirst({ where: { bannerId: b.id }, orderBy: { version: "desc" }, select: { version: true } });
    const version = Math.max(last?.version ?? 0, b.version) + 1;
    const snapshot = buildSnapshot(b, byId, version);
    const now = new Date();
    await tx.banner.update({ where: { id: b.id }, data: { live: snapshot, status: "published", version, publishedAt: now, updatedById: userId } });
    await tx.bannerRevision.create({ data: { bannerId: b.id, version, snapshot, publishedById: userId } });
    await recordEvent({ eventType: "banner.published", actorId: userId, entityType: "Banner", entityId: b.id, metadata: { version, placement: b.placement } }, tx);
    return b.id;
  });
  invalidateBannerCache();
  return getBanner(result);
}

export async function unpublishBanner(userId, id) {
  const b = await findBanner(id);
  if (b.status !== "published") throw conflict("This banner is not published.", "NOT_PUBLISHED");
  await prisma.banner.update({ where: { id: b.id }, data: { status: "draft", live: Prisma.DbNull, updatedById: userId } });
  await recordEvent({ eventType: "banner.unpublished", actorId: userId, entityType: "Banner", entityId: b.id, metadata: { version: b.version } });
  invalidateBannerCache();
  return getBanner(b.id);
}

export async function archiveBanner(userId, id) {
  const b = await findBanner(id);
  await prisma.banner.update({ where: { id: b.id }, data: { status: "archived", live: Prisma.DbNull, updatedById: userId } });
  await recordEvent({ eventType: "banner.archived", actorId: userId, entityType: "Banner", entityId: b.id, metadata: { wasPublished: b.status === "published" } });
  invalidateBannerCache();
  return getBanner(b.id);
}

export async function unarchiveBanner(userId, id) {
  const b = await findBanner(id);
  if (b.status !== "archived") throw conflict("This banner is not archived.", "NOT_ARCHIVED");
  await prisma.banner.update({ where: { id: b.id }, data: { status: "draft", updatedById: userId } });
  await recordEvent({ eventType: "banner.unarchived", actorId: userId, entityType: "Banner", entityId: b.id });
  return getBanner(b.id);
}

/** Soft delete. Published banners are protected: unpublish first. */
export async function deleteBanner(userId, id) {
  const b = await findBanner(id);
  if (b.status === "published") throw conflict("Unpublish this banner before deleting it.", "PUBLISHED");
  await prisma.banner.update({ where: { id: b.id }, data: { deletedAt: new Date(), updatedById: userId } });
  await recordEvent({ eventType: "banner.deleted", actorId: userId, entityType: "Banner", entityId: b.id, metadata: { name: b.name, placement: b.placement } });
  return { id: b.id, deleted: true };
}

export async function duplicateBanner(userId, id) {
  const b = await findBanner(id);
  const data = Object.fromEntries(DRAFT_KEYS.map((k) => [k, b[k]]));
  const copy = await prisma.banner.create({
    data: { ...data, name: `${b.name} (copy)`.slice(0, 120), status: "draft", displayOrder: await nextOrder(b.placement), createdById: userId, updatedById: userId },
  });
  await recordEvent({ eventType: "banner.duplicated", actorId: userId, entityType: "Banner", entityId: copy.id, metadata: { from: b.id } });
  return getBanner(copy.id);
}

/** Put a previous revision back live (as a new version) and back into the draft. */
export async function restoreRevision(userId, id, revisionId) {
  const result = await prisma.$transaction(async (tx) => {
    const b = await lockBanner(tx, id);
    if (b.status === "archived") throw conflict("Restore the banner from the archive first.", "ARCHIVED");
    const rev = await tx.bannerRevision.findFirst({ where: { id: String(revisionId), bannerId: b.id } });
    if (!rev) throw notFound("Version not found");
    const last = await tx.bannerRevision.findFirst({ where: { bannerId: b.id }, orderBy: { version: "desc" }, select: { version: true } });
    const version = (last?.version ?? 0) + 1;
    const s = rev.snapshot;
    const snapshot = { ...s, version };
    const draft = {
      placement: s.placement, categoryId: s.categoryId, mediaType: s.mediaType, heading: s.heading, description: s.description,
      ctaLabel: s.ctaLabel, ctaUrl: s.ctaUrl, altText: s.altText, textAlign: s.textAlign, textColor: s.textColor,
      backgroundColor: s.backgroundColor, durationMs: s.durationMs,
      startAt: s.startAt ? new Date(s.startAt) : null, endAt: s.endAt ? new Date(s.endAt) : null,
      desktopAssetId: s.assetIds?.desktop ?? null, tabletAssetId: s.assetIds?.tablet ?? null,
      mobileAssetId: s.assetIds?.mobile ?? null, posterAssetId: s.assetIds?.poster ?? null,
    };
    const now = new Date();
    await tx.banner.update({
      where: { id: b.id },
      data: { ...draft, live: snapshot, status: "published", version, publishedAt: now, draftUpdatedAt: now, updatedById: userId },
    });
    await tx.bannerRevision.create({ data: { bannerId: b.id, version, snapshot, publishedById: userId } });
    await recordEvent({ eventType: "banner.restored", actorId: userId, entityType: "Banner", entityId: b.id, metadata: { fromVersion: rev.version, version } }, tx);
    return b.id;
  });
  invalidateBannerCache();
  return getBanner(result);
}

const reorderSchema = z.object({ placement: z.enum(PLACEMENT_KEYS), ids: z.array(z.string().max(64)).min(1).max(ADMIN_LIST_LIMIT) }).strict();

/** Display order within one placement; live immediately (no republish needed). */
export async function reorderBanners(userId, body) {
  const { placement, ids } = reorderSchema.parse(body ?? {});
  if (new Set(ids).size !== ids.length) throw badRequest("Duplicate banner in the order.", "DUPLICATE_ID");
  const found = await prisma.banner.findMany({ where: { id: { in: ids }, placement, deletedAt: null }, select: { id: true } });
  if (found.length !== ids.length) throw badRequest("Every banner must belong to this placement.", "WRONG_PLACEMENT");
  await prisma.$transaction(ids.map((id, i) => prisma.banner.update({ where: { id }, data: { displayOrder: i } })));
  await recordEvent({ eventType: "banner.reordered", actorId: userId, entityType: "Banner", metadata: { placement, count: ids.length } });
  invalidateBannerCache();
  return listBanners({ placement });
}
