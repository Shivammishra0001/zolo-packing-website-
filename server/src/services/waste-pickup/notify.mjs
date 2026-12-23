// Operational WhatsApp notices for pickups (collector offers, addresses,
// customer updates). Free-form messages are only allowed inside WhatsApp's
// 24-hour window; outside it an approved template is required, and none exists
// yet for these notices, so the send is skipped and the team is told instead.
import { prisma } from "../../lib/prisma.mjs";
import { notifyRoles } from "../events.mjs";
import { getNotificationSettings } from "../settings.mjs";
import { getBotSettings, sendConversationMessage, windowIsOpen } from "../whatsapp-bot.mjs";
import * as msg from "./messages.mjs";

const slotLabel = (r) => {
  if (!r.pickupScheduledFor) return "time to be confirmed";
  const day = r.pickupScheduledFor.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  return `${day}, ${r.pickupSlotWindow?.label ?? r.pickupScheduledFor.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}`;
};

/** Send to any WhatsApp number when policy allows; returns the outcome, never throws. */
export async function sendToNumber(phone, { body, payload = null }, { purpose }) {
  try {
    const [bot, settings] = await Promise.all([getBotSettings(), getNotificationSettings()]);
    if (bot.testMode && !bot.testNumbers.includes(phone)) return { status: "SKIPPED", error: "Test mode: recipient is not an approved test number" };
    const conversation = await prisma.whatsAppConversation.findUnique({ where: { phoneNumberId_phone: { phoneNumberId: settings.whatsapp.phoneNumberId ?? "", phone } } });
    if (!conversation || !windowIsOpen(conversation.lastInboundAt)) {
      return { status: "SKIPPED", error: `Outside the 24-hour WhatsApp window and no approved template exists for ${purpose}` };
    }
    const sent = await sendConversationMessage(conversation, { body, payload, sender: "BOT", meta: { intent: purpose } });
    return { status: sent.status, error: sent.error ?? null };
  } catch (e) {
    console.error(`[waste] ${purpose} send failed:`, e.message);
    return { status: "FAILED", error: e.message };
  }
}

const loadAssignment = (id) => prisma.pickupAssignment.findUnique({
  where: { id },
  include: {
    collector: { include: { user: { select: { firstName: true, lastName: true } } } },
    recyclingRequest: { include: { pickupSlotWindow: true, wasteQuote: true } },
  },
});

async function teamNote(request, text) {
  await notifyRoles(["admin", "operations_admin"], { type: "pickup.notice_not_sent", title: "WhatsApp notice not sent", body: `${request.requestNumber}: ${text}`.slice(0, 300), entityType: "RecyclingRequest", entityId: request.id });
}

export async function notifyCollector(assignmentId) {
  const a = await loadAssignment(assignmentId);
  if (!a) return { status: "SKIPPED", error: "assignment not found" };
  const r = a.recyclingRequest;
  const area = r.wasteQuote?.serviceAreaId ? (await prisma.pickupServiceArea.findUnique({ where: { id: r.wasteQuote.serviceAreaId } }))?.name : null;
  const minutes = Math.max(1, Math.round((a.expiresAt.getTime() - Date.now()) / 60_000));
  const details = { assignmentId: a.id, requestNumber: r.requestNumber, area: area ?? r.pickupCity ?? "see app", slotLabel: slotLabel(r), material: r.material, minGrams: r.estimatedMinGrams ?? 0, maxGrams: r.estimatedMaxGrams ?? 0, distanceKm: a.distanceKm ?? "?", expiresMinutes: minutes };
  const result = await sendToNumber(a.collector.whatsappNumber, {
    body: `Pickup offer ${r.requestNumber}: ${r.material}, ${details.slotLabel}. [Accept pickup] [Decline]`,
    payload: msg.collectorOfferMessage(details),
  }, { purpose: "collector pickup offers" });
  if (result.status !== "SENT") await teamNote(r, `collector offer not delivered on WhatsApp (${result.error}). They can still accept in the collector app.`);
  return result;
}

export async function sendCollectorAddress(assignmentId) {
  const a = await loadAssignment(assignmentId);
  if (!a) return null;
  const r = a.recyclingRequest;
  const body = msg.collectorAddressText({ requestNumber: r.requestNumber, slotLabel: slotLabel(r), name: r.pickupName, phone: r.pickupPhone, address: r.pickupLine1, landmark: r.pickupLandmark, latitude: r.pickupLatitude, longitude: r.pickupLongitude });
  const result = await sendToNumber(a.collector.whatsappNumber, { body }, { purpose: "collector pickup details" });
  if (result.status !== "SENT") await teamNote(r, `pickup address not sent to the collector (${result.error}); it is shown in the collector app.`);
  return result;
}

export async function notifyCustomerOfCollector(assignmentId) {
  const a = await loadAssignment(assignmentId);
  if (!a?.recyclingRequest.pickupPhone) return null;
  const r = a.recyclingRequest;
  const body = msg.collectorAssignedText({ requestNumber: r.requestNumber, collectorName: a.collector.user.firstName, vehicle: a.collector.vehicleType, slotLabel: slotLabel(r) });
  const result = await sendToNumber(r.pickupPhone, { body }, { purpose: "pickup collector updates" });
  if (result.status !== "SENT") await teamNote(r, `customer not told about the collector (${result.error}).`);
  return result;
}

export { slotLabel };
