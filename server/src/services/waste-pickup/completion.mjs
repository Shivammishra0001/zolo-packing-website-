// Collector app: my pickups, accept/decline, and completion with the weighed
// quantity, the customer's pickup code and proof photos. The final credits and
// money are CALCULATED from the verified weight and the rule; the admin still
// approves through the existing recycling workflow before anything is awarded.
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "../../lib/prisma.mjs";
import { badRequest, conflict, notFound } from "../../lib/http.mjs";
import { putPrivate, readPrivate, supportedPrivateMime } from "../../lib/storage.mjs";
import { recordEvent, notifyRoles } from "../events.mjs";
import { calculateCredits, quantity, RECYCLING_CONDITIONS } from "../recycling.mjs";
import { calculatePayout } from "./estimate.mjs";
import { hashPickupCode } from "./booking.mjs";
import { requireCollector, respondToOffer } from "./collectors.mjs";
import { slotLabel } from "./notify.mjs";
import { sniffImage } from "./vision.mjs";

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const MAX_PROOFS = 4;
const MAX_CODE_ATTEMPTS = 5;
const VISIBLE = ["OFFERED", "ACCEPTED", "COMPLETED"];

const shapeForCollector = (a) => {
  const r = a.recyclingRequest;
  // Customer details only while the collector still has a live pickup to do.
  const accepted = a.status === "ACCEPTED" && r.status === "PICKUP_SCHEDULED";
  return {
    assignmentId: a.id, status: a.status, expiresAt: a.expiresAt, distanceKm: a.distanceKm,
    requestNumber: r.requestNumber, requestStatus: r.status, material: r.material, unit: r.unit,
    estimatedMinGrams: r.estimatedMinGrams, estimatedMaxGrams: r.estimatedMaxGrams,
    slot: slotLabel(r), scheduledFor: r.pickupScheduledFor,
    // Released only after the collector has accepted.
    customer: accepted ? { name: r.pickupName, phone: r.pickupPhone, address: r.pickupLine1, landmark: r.pickupLandmark, latitude: r.pickupLatitude, longitude: r.pickupLongitude } : null,
    verifiedQuantity: r.verifiedQuantityMilli != null ? r.verifiedQuantityMilli / 1000 : null,
    calculatedCredits: r.calculatedCredits, payoutAmountMinor: r.payoutAmountMinor,
  };
};
const assignmentInclude = { recyclingRequest: { include: { pickupSlotWindow: true } } };

export async function myPickups(user) {
  const profile = await requireCollector(user);
  const rows = await prisma.pickupAssignment.findMany({ where: { collectorId: profile.id, status: { in: VISIBLE } }, include: assignmentInclude, orderBy: [{ status: "asc" }, { offeredAt: "desc" }], take: 100 });
  return { collector: { name: profile.user.firstName, isAvailable: profile.isAvailable, vehicleType: profile.vehicleType, capacityKg: profile.capacityKg }, pickups: rows.map(shapeForCollector) };
}

async function ownAssignment(user, assignmentId) {
  const profile = await requireCollector(user);
  const a = await prisma.pickupAssignment.findUnique({ where: { id: assignmentId }, include: assignmentInclude });
  if (!a || a.collectorId !== profile.id) throw notFound("Pickup not found"); // 404, never "someone else's"
  return { profile, a };
}

export async function myPickup(user, assignmentId) {
  const { a } = await ownAssignment(user, assignmentId);
  return shapeForCollector(a);
}

export async function respond(user, assignmentId, accept) {
  const profile = await requireCollector(user);
  await respondToOffer(profile, assignmentId, accept);
  return myPickup(user, assignmentId);
}

export async function setAvailability(user, isAvailable) {
  const profile = await requireCollector(user);
  await prisma.collectorProfile.update({ where: { id: profile.id }, data: { isAvailable: Boolean(isAvailable) } });
  return { isAvailable: Boolean(isAvailable) };
}

const completeSchema = z.object({
  verifiedQuantity: quantity("Weighed quantity"), // same limits as the admin's verify form
  pickupCode: z.string().regex(/^\d{4}$/, "Enter the 4-digit code from the customer"),
  condition: z.enum(RECYCLING_CONDITIONS).optional(), // same vocabulary as the admin verify form
  notes: z.string().trim().max(500).optional(),
  proofs: z.array(z.object({ fileName: z.string().trim().min(1).max(120), mime: z.string(), dataBase64: z.string().min(1) }).strict()).min(1, "Add at least one photo of the weighed material").max(MAX_PROOFS),
}).strict(); // a collector-sent credits or amount is refused: the server calculates

const codeMatches = (code, hash) => {
  if (!hash) return false;
  const a = Buffer.from(hashPickupCode(code), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Record the weighed quantity. Moves the request PICKUP_SCHEDULED -> RECEIVED ->
 * UNDER_VERIFICATION with the server's calculation; approval stays with an admin.
 */
export async function completePickup(user, assignmentId, body) {
  const v = completeSchema.parse(body ?? {});
  const { profile, a } = await ownAssignment(user, assignmentId);
  if (a.status !== "ACCEPTED") throw conflict("Accept the pickup before completing it", "NOT_ACCEPTED");
  const r = a.recyclingRequest;
  if (r.status !== "PICKUP_SCHEDULED") throw conflict("This pickup is no longer open", "INVALID_TRANSITION");
  const failures = await prisma.recyclingStatusHistory.count({ where: { recyclingRequestId: r.id, note: "Pickup code rejected" } });
  if (failures >= MAX_CODE_ATTEMPTS) throw conflict("Too many wrong codes. Ask the Zolo team to verify this pickup.", "CODE_LOCKED");
  if (!codeMatches(v.pickupCode, r.pickupCodeHash)) {
    await prisma.recyclingStatusHistory.create({ data: { recyclingRequestId: r.id, fromStatus: r.status, toStatus: r.status, changedById: user.id, note: "Pickup code rejected" } });
    throw badRequest("That pickup code is not correct", "CODE_INVALID");
  }

  const proofs = v.proofs.map((p) => {
    const buffer = Buffer.from(p.dataBase64, "base64");
    if (buffer.length > MAX_PROOF_BYTES) throw badRequest("Each photo must be under 5 MB", "FILE_TOO_LARGE");
    const mime = sniffImage(buffer);
    if (!mime || !supportedPrivateMime(mime)) throw badRequest("Proof must be a JPEG, PNG or WebP photo", "FILE_TYPE");
    return { buffer, mime, fileName: p.fileName };
  });
  const rule = r.ruleId ? await prisma.recyclingRule.findUnique({ where: { id: r.ruleId } }) : null;
  if (!rule) throw conflict("This pickup has no recycling rule; ask the Zolo team to set one", "RULE_NOT_FOUND");
  const qtyMilli = Math.round(v.verifiedQuantity * 1000);
  const credits = calculateCredits(qtyMilli, rule.creditsPerUnitX100);
  const payout = calculatePayout(qtyMilli, rule.payoutPerUnitMinor);
  const keys = [];
  for (const p of proofs) keys.push({ ...p, storageKey: await putPrivate({ name: p.fileName, mime: p.mime, buffer: p.buffer }) });

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.recyclingRequest.updateMany({
      where: { id: r.id, status: "PICKUP_SCHEDULED" },
      data: {
        status: "UNDER_VERIFICATION", receivedAt: now, collectedAt: now, collectedById: user.id, customerConfirmedAt: now,
        verifiedQuantityMilli: qtyMilli, calculatedCredits: credits, payoutAmountMinor: payout, verifiedAt: now, verifiedById: user.id,
        condition: v.condition ?? null, adminNotes: v.notes ? `Collector: ${v.notes}` : null,
      },
    });
    if (!count) throw conflict("This pickup was just changed", "INVALID_TRANSITION");
    await tx.recyclingFile.createMany({ data: keys.map((k) => ({ recyclingRequestId: r.id, fileName: k.fileName, storageKey: k.storageKey, mimeType: k.mime, size: k.buffer.length, uploadedById: user.id, kind: "COLLECTION_PROOF" })) });
    await tx.recyclingStatusHistory.createMany({
      data: [
        { recyclingRequestId: r.id, fromStatus: "PICKUP_SCHEDULED", toStatus: "RECEIVED", changedById: user.id, note: `Collected by ${profile.user.firstName}; customer code confirmed` },
        { recyclingRequestId: r.id, fromStatus: "RECEIVED", toStatus: "UNDER_VERIFICATION", changedById: user.id, note: `Weighed ${v.verifiedQuantity} ${rule.unit}: ${credits} credits${payout != null ? `, ₹${(payout / 100).toFixed(2)}` : ""} (estimate was ${((r.estimatedMinGrams ?? 0) / 1000).toFixed(1)}–${((r.estimatedMaxGrams ?? 0) / 1000).toFixed(1)} kg)` },
      ],
    });
    await tx.pickupAssignment.update({ where: { id: a.id }, data: { status: "COMPLETED", respondedAt: a.respondedAt ?? now } });
    await recordEvent({ eventType: "pickup.completed", actorId: user.id, entityType: "RecyclingRequest", entityId: r.id, metadata: { verifiedQuantity: v.verifiedQuantity, credits, payoutMinor: payout, estimatedMinGrams: r.estimatedMinGrams, estimatedMaxGrams: r.estimatedMaxGrams } }, tx);
    await notifyRoles(["admin", "operations_admin"], { type: "pickup.completed", title: "Pickup collected — approve it", body: `${r.requestNumber}: ${v.verifiedQuantity} ${rule.unit} ${rule.material}.`, entityType: "RecyclingRequest", entityId: r.id }, tx);
  });
  return myPickup(user, assignmentId);
}

/** Stream a request photo to its assigned collector (proofs and customer photos). */
export async function readPickupFile(user, assignmentId, fileId) {
  const { a } = await ownAssignment(user, assignmentId);
  if (!["ACCEPTED", "COMPLETED"].includes(a.status)) throw notFound("File not found");
  const file = await prisma.recyclingFile.findFirst({ where: { id: fileId, recyclingRequestId: a.recyclingRequestId } });
  if (!file) throw notFound("File not found");
  const buffer = await readPrivate(file.storageKey);
  if (!buffer) throw notFound("File is missing from storage");
  return { buffer, mimeType: file.mimeType, fileName: file.fileName };
}
