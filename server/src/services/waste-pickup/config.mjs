// Pickup configuration: settings, service areas, daily slot windows.
// All admin-entered; nothing here is seeded with invented business data.
import { z } from "zod";
import { prisma } from "../../lib/prisma.mjs";
import { notFound, conflict } from "../../lib/http.mjs";
import { recordEvent } from "../events.mjs";
import { distanceKm } from "./estimate.mjs";

const IST_OFFSET_MIN = 330;
const MS_PER_MIN = 60_000;
const MS_PER_DAY = 86_400_000;
// A slot can be booked until this many minutes before it starts.
const BOOKING_CUTOFF_MIN = 120;
const MAX_SLOT_OPTIONS = 10; // WhatsApp list messages hold at most 10 rows
const OPEN_REQUEST = { notIn: ["CANCELLED", "REJECTED"] };

// --- Settings ------------------------------------------------------------------
export async function getPickupSettings() {
  return prisma.pickupSetting.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } });
}

const settingsSchema = z.object({
  autoAssign: z.boolean().optional(),
  offerMinutes: z.number().int().min(5).max(24 * 60).optional(),
  quoteValidityHours: z.number().int().min(1).max(24 * 14).optional(),
  slotDaysAhead: z.number().int().min(1).max(14).optional(),
}).strict();

export async function updatePickupSettings(adminId, body) {
  const v = settingsSchema.parse(body ?? {});
  await getPickupSettings();
  const row = await prisma.pickupSetting.update({ where: { id: "default" }, data: { ...v, updatedById: adminId } });
  await recordEvent({ eventType: "pickup.settings_updated", actorId: adminId, entityType: "PickupSetting", entityId: "default", metadata: v });
  return row;
}

// --- Service areas ---------------------------------------------------------------
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const areaSchema = z.object({
  name: z.string().trim().min(2).max(80),
  centreLat: lat,
  centreLng: lng,
  radiusKm: z.number().int().min(1).max(200),
  isActive: z.boolean().optional(),
}).strict();

export const listServiceAreas = () => prisma.pickupServiceArea.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] });

export async function saveServiceArea(adminId, id, body) {
  const v = id ? areaSchema.partial().strict().parse(body ?? {}) : areaSchema.parse(body ?? {});
  if (id && !(await prisma.pickupServiceArea.findUnique({ where: { id } }))) throw notFound("Service area not found");
  const row = id ? await prisma.pickupServiceArea.update({ where: { id }, data: v }) : await prisma.pickupServiceArea.create({ data: v });
  await recordEvent({ eventType: id ? "pickup.area_updated" : "pickup.area_created", actorId: adminId, entityType: "PickupServiceArea", entityId: row.id, metadata: v });
  return row;
}

/** The active area containing a point, nearest centre first, or null. */
export async function findServiceArea(latitude, longitude) {
  const areas = await prisma.pickupServiceArea.findMany({ where: { isActive: true } });
  return areas
    .map((a) => ({ area: a, km: distanceKm(latitude, longitude, a.centreLat, a.centreLng) }))
    .filter((x) => x.km <= x.area.radiusKm)
    .sort((a, b) => a.km - b.km)[0]?.area ?? null;
}

// --- Slot windows -----------------------------------------------------------------
const windowSchema = z.object({
  label: z.string().trim().min(3).max(40),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
  capacity: z.number().int().min(1).max(500),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  isActive: z.boolean().optional(),
}).strict().refine((w) => w.endMinute > w.startMinute, { message: "The window must end after it starts", path: ["endMinute"] });

export const listSlotWindows = () => prisma.pickupSlotWindow.findMany({ orderBy: [{ isActive: "desc" }, { startMinute: "asc" }] });

export async function saveSlotWindow(adminId, id, body) {
  const existing = id ? await prisma.pickupSlotWindow.findUnique({ where: { id } }) : null;
  if (id && !existing) throw notFound("Pickup window not found");
  const v = windowSchema.parse({ ...(existing ? { label: existing.label, startMinute: existing.startMinute, endMinute: existing.endMinute, capacity: existing.capacity } : {}), ...(body ?? {}) });
  const row = id ? await prisma.pickupSlotWindow.update({ where: { id }, data: v }) : await prisma.pickupSlotWindow.create({ data: v });
  await recordEvent({ eventType: id ? "pickup.window_updated" : "pickup.window_created", actorId: adminId, entityType: "PickupSlotWindow", entityId: row.id, metadata: v });
  return row;
}

// --- Slots ---------------------------------------------------------------------------
/** UTC midnight that represents an IST calendar date. */
export function istDate(instant) {
  const shifted = new Date(instant.getTime() + IST_OFFSET_MIN * MS_PER_MIN);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
}

/** The real start/end instants of a window on an IST date. */
export function slotInstants(date, window) {
  const midnightIst = date.getTime() - IST_OFFSET_MIN * MS_PER_MIN;
  return { startsAt: new Date(midnightIst + window.startMinute * MS_PER_MIN), endsAt: new Date(midnightIst + window.endMinute * MS_PER_MIN) };
}

const dayLabel = (date) => date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Bookable slots from now, soonest first: [{ id, date, windowId, label, startsAt, endsAt, remaining }]. */
export async function availableSlots({ now = new Date(), daysAhead } = {}) {
  const days = daysAhead ?? (await getPickupSettings()).slotDaysAhead;
  const windows = await prisma.pickupSlotWindow.findMany({ where: { isActive: true }, orderBy: { startMinute: "asc" } });
  if (!windows.length) return [];
  const today = istDate(now);
  const candidates = [];
  for (let d = 0; d <= days; d++) {
    const date = new Date(today.getTime() + d * MS_PER_DAY);
    for (const w of windows) {
      if (!w.weekdays.includes(date.getUTCDay())) continue;
      const { startsAt, endsAt } = slotInstants(date, w);
      if (startsAt.getTime() - now.getTime() < BOOKING_CUTOFF_MIN * MS_PER_MIN) continue;
      candidates.push({ date, window: w, startsAt, endsAt });
    }
  }
  if (!candidates.length) return [];
  const booked = await prisma.recyclingRequest.groupBy({
    by: ["pickupScheduledFor", "pickupSlotWindowId"],
    where: { status: OPEN_REQUEST, pickupSlotWindowId: { in: windows.map((w) => w.id) }, pickupScheduledFor: { in: candidates.map((c) => c.startsAt) } },
    _count: { _all: true },
  });
  const used = new Map(booked.map((b) => [`${b.pickupSlotWindowId}|${b.pickupScheduledFor?.toISOString()}`, b._count._all]));
  return candidates
    .map((c) => ({ ...c, remaining: c.window.capacity - (used.get(`${c.window.id}|${c.startsAt.toISOString()}`) ?? 0) }))
    .filter((c) => c.remaining > 0)
    .slice(0, MAX_SLOT_OPTIONS)
    .map((c) => ({
      id: `${c.date.toISOString().slice(0, 10)}_${c.window.id}`,
      date: c.date.toISOString().slice(0, 10),
      windowId: c.window.id,
      label: `${dayLabel(c.date)}, ${c.window.label}`,
      startsAt: c.startsAt.toISOString(),
      endsAt: c.endsAt.toISOString(),
      remaining: c.remaining,
    }));
}

/**
 * Inside a transaction: lock the window row, recount, and refuse a full slot.
 * Two customers tapping the last place at once cannot both get it.
 */
export async function reserveSlot(tx, { windowId, date }) {
  const [window] = await tx.$queryRaw`SELECT * FROM "PickupSlotWindow" WHERE "id" = ${windowId} FOR UPDATE`;
  if (!window || !window.isActive) throw conflict("That pickup window is no longer offered", "SLOT_UNAVAILABLE");
  const day = new Date(`${date}T00:00:00.000Z`);
  if (!window.weekdays.includes(day.getUTCDay())) throw conflict("No pickups on that day", "SLOT_UNAVAILABLE");
  const { startsAt, endsAt } = slotInstants(day, window);
  if (startsAt.getTime() - Date.now() < BOOKING_CUTOFF_MIN * MS_PER_MIN) throw conflict("That slot is too soon to book", "SLOT_UNAVAILABLE");
  const taken = await tx.recyclingRequest.count({ where: { pickupSlotWindowId: windowId, pickupScheduledFor: startsAt, status: OPEN_REQUEST } });
  if (taken >= window.capacity) throw conflict("That slot has just been filled", "SLOT_FULL");
  return { startsAt, endsAt, window };
}
