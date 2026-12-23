// Quote -> RecyclingRequest, inside one transaction with the slot reservation.
// The request joins the EXISTING recycling workflow (PICKUP_SCHEDULED), so the
// admin pages, verification and approval all apply unchanged.
import { createHash, randomInt } from "node:crypto";
import { prisma } from "../../lib/prisma.mjs";
import { recordEvent, notifyRoles } from "../events.mjs";
import { ensureWhatsAppCustomer } from "../crm.mjs";
import { nextRequestNumber } from "../recycling.mjs";
import { reserveSlot } from "./config.mjs";

const CODE_DIGITS = 4;

export const hashPickupCode = (code) => createHash("sha256").update(`pickup:${code}`).digest("hex");
const newPickupCode = () => String(randomInt(0, 10 ** CODE_DIGITS)).padStart(CODE_DIGITS, "0");



/**
 * Reserve the slot and create the pickup request. Throws SLOT_FULL /
 * SLOT_UNAVAILABLE (409) when the slot cannot be had; nothing is written then.
 * @returns {{ request, code, slot }}
 */
export async function bookPickup({ quote, conversation, windowId, date }) {
  const code = newPickupCode();
  const result = await prisma.$transaction(async (tx) => {
    // Re-read under lock: a double tap must not book twice.
    const [fresh] = await tx.$queryRaw`SELECT "status", "recyclingRequestId" FROM "WasteQuote" WHERE "id" = ${quote.id} FOR UPDATE`;
    if (!fresh || fresh.status !== "AWAITING_SLOT" || fresh.recyclingRequestId) return { duplicate: true };
    const slot = await reserveSlot(tx, { windowId, date });
    const user = await ensureWhatsAppCustomer(tx, conversation, "waste_pickup");
    const requestNumber = await nextRequestNumber(tx);
    const photos = Array.isArray(quote.photos) ? quote.photos : [];
    const request = await tx.recyclingRequest.create({
      data: {
        requestNumber, userId: user.id, status: "PICKUP_SCHEDULED", source: "whatsapp",
        material: quote.material, unit: quote.unit, ruleId: quote.ruleId,
        estimatedQuantityMilli: quote.unit === "g" ? quote.estimatedMaxGrams * 1000 : quote.estimatedMaxGrams,
        estimatedMinGrams: quote.estimatedMinGrams, estimatedMaxGrams: quote.estimatedMaxGrams,
        description: `WhatsApp estimate ${quote.quoteNumber}`,
        pickupName: conversation.contactName || `${user.firstName}${user.lastName ? ` ${user.lastName}` : ""}`,
        pickupPhone: conversation.phone, pickupLine1: quote.addressText, pickupLandmark: quote.landmark,
        pickupLatitude: quote.latitude, pickupLongitude: quote.longitude,
        pickupScheduledFor: slot.startsAt, pickupSlotEndsAt: slot.endsAt, pickupSlotWindowId: windowId,
        pickupCodeHash: hashPickupCode(code),
        files: { create: photos.map((p, i) => ({ fileName: `whatsapp-photo-${i + 1}`, storageKey: p.storageKey, mimeType: p.mimeType, size: p.size, uploadedById: user.id, kind: "CUSTOMER_PHOTO" })) },
      },
    });
    await tx.recyclingStatusHistory.createMany({
      data: [
        { recyclingRequestId: request.id, fromStatus: null, toStatus: "PENDING", note: `Created from WhatsApp estimate ${quote.quoteNumber}` },
        { recyclingRequestId: request.id, fromStatus: "PENDING", toStatus: "PICKUP_SCHEDULED", note: `Customer chose ${slot.window.label} on ${date}` },
      ],
    });
    await tx.wasteQuote.update({ where: { id: quote.id }, data: { status: "SCHEDULED", userId: user.id, recyclingRequestId: request.id, slotDate: new Date(`${date}T00:00:00.000Z`), slotWindowId: windowId } });
    if (!conversation.userId) await tx.whatsAppConversation.update({ where: { id: conversation.id }, data: { userId: user.id } });
    await recordEvent({ eventType: "recycling.whatsapp_scheduled", entityType: "RecyclingRequest", entityId: request.id, metadata: { requestNumber, quoteNumber: quote.quoteNumber, slot: `${date} ${slot.window.label}` } }, tx);
    await notifyRoles(["admin", "operations_admin"], {
      type: "recycling.new", title: "New WhatsApp pickup booked",
      body: `${requestNumber} — ${quote.material}, ${date} ${slot.window.label}.`, entityType: "RecyclingRequest", entityId: request.id,
    }, tx);
    return { request, slot };
  });
  return result.duplicate ? { duplicate: true } : { ...result, code };
}
