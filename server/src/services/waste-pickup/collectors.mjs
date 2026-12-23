// Collection partners: admin-managed accounts, eligibility, offers, acceptance.
// An offer shows the area, slot and waste only; the exact address and phone are
// released to the collector after they accept (data minimisation).
import { z } from "zod";
import { prisma } from "../../lib/prisma.mjs";
import { badRequest, conflict, forbidden, notFound } from "../../lib/http.mjs";
import { hashPassword } from "../../lib/crypto.mjs";
import { recordEvent, notifyRoles } from "../events.mjs";
import { placeholderEmail } from "../crm.mjs";
import { getPickupSettings } from "./config.mjs";
import { roadDistanceKm } from "./estimate.mjs";
import { notifyCollector, notifyCustomerOfCollector, sendCollectorAddress } from "./notify.mjs";

export const VEHICLES = ["bicycle", "two_wheeler", "three_wheeler", "mini_truck", "truck"];
const OPEN_ASSIGNMENT = ["OFFERED", "ACCEPTED"];
const MS_PER_MIN = 60_000;

const phone10 = z.string().transform((s) => s.replace(/\D/g, "").slice(-10)).refine((s) => s.length === 10, "Enter a 10-digit mobile number");
const profileFields = {
  vehicleType: z.enum(VEHICLES),
  capacityKg: z.number().int().min(1).max(20_000),
  baseLat: z.number().min(-90).max(90),
  baseLng: z.number().min(-180).max(180),
  serviceRadiusKm: z.number().int().min(1).max(200),
  isAvailable: z.boolean().optional(),
  isActive: z.boolean().optional(),
};
const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: phone10,
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  ...profileFields,
}).strict();
const updateSchema = z.object(profileFields).partial().strict();

const shape = (c) => ({
  id: c.id, userId: c.userId, name: [c.user?.firstName, c.user?.lastName].filter(Boolean).join(" "), phone: c.user?.phone ?? null,
  whatsappNumber: c.whatsappNumber, vehicleType: c.vehicleType, capacityKg: c.capacityKg, baseLat: c.baseLat, baseLng: c.baseLng,
  serviceRadiusKm: c.serviceRadiusKm, isAvailable: c.isAvailable, isActive: c.isActive && c.user?.isActive !== false,
  openAssignments: c._count?.assignments ?? undefined,
});
const include = { user: { select: { firstName: true, lastName: true, phone: true, isActive: true } }, _count: { select: { assignments: { where: { status: { in: OPEN_ASSIGNMENT } } } } } };

export async function listCollectors() {
  const rows = await prisma.collectorProfile.findMany({ include, orderBy: [{ isActive: "desc" }, { createdAt: "asc" }] });
  return rows.map(shape);
}

/** Admin creates a collector login. Collectors never self-register. */
export async function createCollector(adminId, body) {
  const v = createSchema.parse(body ?? {});
  const email = v.email || placeholderEmail(v.phone);
  const [firstName, ...rest] = v.name.split(/\s+/);
  const row = await prisma.$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { phone: v.phone } })) throw conflict("An account with this phone number already exists", "PHONE_TAKEN");
    if (await tx.user.findUnique({ where: { email } })) throw conflict("An account with this email already exists", "EMAIL_TAKEN");
    const user = await tx.user.create({
      data: { email, phone: v.phone, firstName, lastName: rest.join(" ") || null, passwordHash: await hashPassword(v.password), role: "collection_partner", isActive: true },
    });
    const profile = await tx.collectorProfile.create({
      data: {
        userId: user.id, whatsappNumber: `91${v.phone}`, vehicleType: v.vehicleType, capacityKg: v.capacityKg,
        baseLat: v.baseLat, baseLng: v.baseLng, serviceRadiusKm: v.serviceRadiusKm, isAvailable: v.isAvailable ?? true, isActive: v.isActive ?? true,
      },
      include,
    });
    await recordEvent({ eventType: "collector.created", actorId: adminId, entityType: "CollectorProfile", entityId: profile.id, metadata: { vehicleType: v.vehicleType, capacityKg: v.capacityKg } }, tx);
    return profile;
  });
  return shape(row);
}

export async function updateCollector(adminId, id, body) {
  const v = updateSchema.parse(body ?? {});
  if (!(await prisma.collectorProfile.findUnique({ where: { id } }))) throw notFound("Collector not found");
  const row = await prisma.collectorProfile.update({ where: { id }, data: v, include });
  await recordEvent({ eventType: "collector.updated", actorId: adminId, entityType: "CollectorProfile", entityId: id, metadata: v });
  return shape(row);
}

/** The signed-in collector's profile, or 403. */
export async function requireCollector(user) {
  const profile = await prisma.collectorProfile.findUnique({ where: { userId: user.id }, include });
  if (!profile || !profile.isActive) throw forbidden("No active collector profile for this account");
  return profile;
}

// --- Eligibility ---------------------------------------------------------------------
/**
 * Every active collector with the reason they can or cannot take this pickup,
 * eligible ones first by estimated road distance.
 */
export async function eligibleCollectors(request) {
  if (request.pickupLatitude == null || request.pickupLongitude == null) return [];
  const collectors = await prisma.collectorProfile.findMany({ where: { isActive: true, user: { isActive: true } }, include });
  const declined = new Set((await prisma.pickupAssignment.findMany({
    where: { recyclingRequestId: request.id, status: { in: ["DECLINED", "EXPIRED"] } }, select: { collectorId: true },
  })).map((a) => a.collectorId));
  const busy = new Set(request.pickupScheduledFor ? (await prisma.pickupAssignment.findMany({
    where: { status: { in: OPEN_ASSIGNMENT }, recyclingRequestId: { not: request.id }, recyclingRequest: { pickupScheduledFor: request.pickupScheduledFor } },
    select: { collectorId: true },
  })).map((a) => a.collectorId) : []);
  const neededKg = Math.ceil((request.estimatedMaxGrams ?? 0) / 1000);
  return collectors.map((c) => {
    const distanceKm = roadDistanceKm(c.baseLat, c.baseLng, request.pickupLatitude, request.pickupLongitude);
    const reason = !c.isAvailable ? "marked unavailable"
      : distanceKm > c.serviceRadiusKm ? `outside ${c.serviceRadiusKm} km service radius`
        : c.capacityKg < neededKg ? `vehicle carries ${c.capacityKg} kg, pickup may be ${neededKg} kg`
          : busy.has(c.id) ? "already booked for this slot"
            : declined.has(c.id) ? "declined or missed this pickup" : null;
    return { ...shape(c), distanceKm, eligible: reason === null, reason };
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible) || a.distanceKm - b.distanceKm);
}

const requestForAssignment = (id) => prisma.recyclingRequest.findUnique({ where: { id }, include: { pickupSlotWindow: true, assignments: { where: { status: { in: OPEN_ASSIGNMENT } } } } });

/** Offer a pickup to one collector (cancelling any open offer) and notify them. */
export async function offerPickup(requestId, collectorId, { method, adminId = null }) {
  const settings = await getPickupSettings();
  const request = await requestForAssignment(requestId);
  if (!request) throw notFound("Recycling request not found");
  if (request.status !== "PICKUP_SCHEDULED") throw conflict("Only scheduled pickups can be assigned", "INVALID_TRANSITION");
  const candidate = (await eligibleCollectors(request)).find((c) => c.id === collectorId);
  if (!candidate) throw notFound("Collector not found");
  if (!candidate.eligible && method === "AUTO") throw badRequest(`Collector not eligible: ${candidate.reason}`, "COLLECTOR_NOT_ELIGIBLE");
  const assignment = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RecyclingRequest" WHERE "id" = ${requestId} FOR UPDATE`;
    await tx.pickupAssignment.updateMany({ where: { recyclingRequestId: requestId, status: { in: OPEN_ASSIGNMENT } }, data: { status: "CANCELLED", respondedAt: new Date(), note: "Replaced by a new assignment" } });
    const a = await tx.pickupAssignment.create({
      data: { recyclingRequestId: requestId, collectorId, method, assignedById: adminId, distanceKm: candidate.distanceKm, expiresAt: new Date(Date.now() + settings.offerMinutes * MS_PER_MIN), note: candidate.eligible ? null : `Assigned despite: ${candidate.reason}` },
    });
    await recordEvent({ eventType: "pickup.offered", actorId: adminId, entityType: "RecyclingRequest", entityId: requestId, metadata: { collectorId, method, distanceKm: candidate.distanceKm, overrides: candidate.reason } }, tx);
    return a;
  });
  const notified = await notifyCollector(assignment.id);
  return { assignment, notified };
}

/** Offer to the nearest eligible collector; tell the team when nobody fits. */
export async function autoAssign(requestId) {
  const request = await requestForAssignment(requestId);
  if (!request || request.status !== "PICKUP_SCHEDULED" || request.assignments.length) return { skipped: true };
  const best = (await eligibleCollectors(request)).find((c) => c.eligible);
  if (!best) {
    await notifyRoles(["admin", "operations_admin"], { type: "pickup.unassigned", title: "No collector available", body: `${request.requestNumber} needs a collector assigned manually.`, entityType: "RecyclingRequest", entityId: requestId });
    return { assigned: false };
  }
  return { assigned: true, ...(await offerPickup(requestId, best.id, { method: "AUTO" })) };
}

/** Collector accepts or declines (from WhatsApp or the collector app). */
export async function respondToOffer(collectorProfile, assignmentId, accept) {
  const a = await prisma.pickupAssignment.findUnique({ where: { id: assignmentId } });
  if (!a || a.collectorId !== collectorProfile.id) throw notFound("Pickup offer not found");
  if (a.status === (accept ? "ACCEPTED" : "DECLINED")) return { assignment: a, unchanged: true };
  if (a.status !== "OFFERED") throw conflict(`This offer is already ${a.status.toLowerCase()}`, "OFFER_CLOSED");
  if (a.expiresAt < new Date()) throw conflict("This offer has expired", "OFFER_EXPIRED");
  const request = await prisma.recyclingRequest.findUnique({ where: { id: a.recyclingRequestId }, select: { status: true } });
  if (request?.status !== "PICKUP_SCHEDULED") throw conflict("This pickup is no longer scheduled", "OFFER_CLOSED");
  const { count } = await prisma.pickupAssignment.updateMany({ where: { id: a.id, status: "OFFERED" }, data: { status: accept ? "ACCEPTED" : "DECLINED", respondedAt: new Date() } });
  if (!count) throw conflict("This offer was just changed", "OFFER_CLOSED");
  await recordEvent({ eventType: accept ? "pickup.accepted" : "pickup.declined", actorId: collectorProfile.userId, entityType: "RecyclingRequest", entityId: a.recyclingRequestId, metadata: { assignmentId: a.id } });
  if (accept) {
    await sendCollectorAddress(a.id);
    await notifyCustomerOfCollector(a.id);
  } else if ((await getPickupSettings()).autoAssign) {
    await autoAssign(a.recyclingRequestId);
  } else {
    await notifyRoles(["admin", "operations_admin"], { type: "pickup.declined", title: "Collector declined a pickup", body: "A pickup needs reassigning.", entityType: "RecyclingRequest", entityId: a.recyclingRequestId });
  }
  return { assignment: await prisma.pickupAssignment.findUnique({ where: { id: a.id } }) };
}

/** Sweep: offers past their deadline expire and (with auto-assign) move on. Never throws. */
export async function expireOffers() {
  try {
    const due = await prisma.pickupAssignment.findMany({ where: { status: "OFFERED", expiresAt: { lt: new Date() } }, select: { id: true, recyclingRequestId: true } });
    if (!due.length) return 0;
    const auto = (await getPickupSettings()).autoAssign;
    for (const a of due) {
      const { count } = await prisma.pickupAssignment.updateMany({ where: { id: a.id, status: "OFFERED" }, data: { status: "EXPIRED", respondedAt: new Date() } });
      if (count && auto) await autoAssign(a.recyclingRequestId).catch((e) => console.error("[waste] reassign failed:", e.message));
    }
    return due.length;
  } catch (e) {
    console.error("[waste] offer sweep:", e.message);
    return 0;
  }
}

const SWEEP_INTERVAL_MS = 60_000;
let sweepTimer = null;
export function startOfferSweep() {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => void expireOffers(), SWEEP_INTERVAL_MS);
  sweepTimer.unref?.();
}
export function stopOfferSweep() {
  if (sweepTimer) clearInterval(sweepTimer);
  sweepTimer = null;
}
