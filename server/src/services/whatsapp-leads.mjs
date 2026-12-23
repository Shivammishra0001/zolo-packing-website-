// Sales funnel for WhatsApp enquiries. The stage lives on the conversation
// (the customer's thread), and the backend moves it from real events only:
//
//   requirement captured (memory)   -> REQUIREMENT_IDENTIFIED / QUALIFIED_LEAD
//   product card sent               -> PRODUCTS_RECOMMENDED
//   bulk/custom quote tapped (RFQ)  -> QUOTATION_REQUESTED
//   RFQ quoted by the sales team    -> QUOTATION_SHARED
//   price pushback after a quote    -> NEGOTIATION
//   RFQ accepted / order placed     -> ORDER_CONFIRMED
//   RFQ rejected / expired          -> CLOSED_LOST
//
// Automatic moves only go forward. FOLLOW_UP_REQUIRED and CLOSED_LOST are
// staff decisions (or a closed RFQ), and a customer coming back with a new
// requirement re-enters the funnel. Every move is an audit event.
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { notFound } from "../lib/http.mjs";
import { recordEvent } from "./events.mjs";

export const LEAD_STAGES = [
  "NEW_INQUIRY", "REQUIREMENT_IDENTIFIED", "QUALIFIED_LEAD", "PRODUCTS_RECOMMENDED", "QUOTATION_REQUESTED",
  "QUOTATION_SHARED", "NEGOTIATION", "ORDER_CONFIRMED", "FOLLOW_UP_REQUIRED", "CLOSED_LOST",
];
// Parked stages rank below the funnel, so any real progress moves them back in.
const RANK = Object.fromEntries(LEAD_STAGES.slice(0, 8).map((s, i) => [s, i]));
RANK.FOLLOW_UP_REQUIRED = -1;
RANK.CLOSED_LOST = -1;

/** The stage a requirement profile supports on its own. */
export function stageFromProfile(profile = {}) {
  const need = profile.product || profile.size;
  if (!need) return null;
  const context = profile.city || profile.pincode || profile.timeline || profile.budget || profile.business || profile.customerType;
  return profile.quantity && context ? "QUALIFIED_LEAD" : "REQUIREMENT_IDENTIFIED";
}

export const isForward = (from, to) => (RANK[to] ?? -1) > (RANK[from] ?? -1);

/** Move forward to `to` if that is progress. Returns the stage now stored. */
export async function advanceStage(conversation, to, reason) {
  if (!to || !isForward(conversation.leadStage, to)) return conversation.leadStage;
  const { count } = await prisma.whatsAppConversation.updateMany({
    // Compare-and-set: a concurrent move is not overwritten by a stale read.
    where: { id: conversation.id, leadStage: conversation.leadStage },
    data: { leadStage: to, leadStageAt: new Date() },
  });
  if (!count) return conversation.leadStage;
  await recordEvent({ eventType: "whatsapp.lead_stage", entityType: "WhatsAppConversation", entityId: conversation.id, metadata: { from: conversation.leadStage, to, reason } });
  return to;
}

/**
 * Bring stages in line with the RFQ module and orders for these conversations
 * (the sales team quotes and customers accept outside WhatsApp). Batched: two
 * queries for the whole list.
 */
export async function syncStagesFromRfqs(conversations) {
  const linked = conversations.filter((c) => c.userId && c.leadStage !== "ORDER_CONFIRMED");
  if (!linked.length) return conversations;
  const userIds = [...new Set(linked.map((c) => c.userId))];
  const rfqs = await prisma.rfq.findMany({
    where: { userId: { in: userIds }, source: "whatsapp" }, orderBy: { createdAt: "desc" },
    select: { userId: true, status: true, createdAt: true, orders: { select: { id: true }, take: 1 } },
  });
  const latest = new Map();
  for (const r of rfqs) if (!latest.has(r.userId)) latest.set(r.userId, r);
  const out = [];
  for (const c of conversations) {
    const r = c.userId ? latest.get(c.userId) : null;
    let to = null;
    if (r?.status === "ACCEPTED" || r?.orders.length) to = "ORDER_CONFIRMED";
    else if (r?.status === "QUOTED") to = "QUOTATION_SHARED";
    // A closed RFQ parks the lead only if nothing happened after it.
    else if (r && ["REJECTED", "EXPIRED", "CANCELLED"].includes(r.status) && (RANK[c.leadStage] ?? -1) <= RANK.QUOTATION_SHARED && c.leadStage !== "CLOSED_LOST" && (!c.leadStageAt || c.leadStageAt <= r.createdAt)) to = "CLOSED_LOST";
    if (to === "CLOSED_LOST") {
      await prisma.whatsAppConversation.update({ where: { id: c.id }, data: { leadStage: to, leadStageAt: new Date() } });
      await recordEvent({ eventType: "whatsapp.lead_stage", entityType: "WhatsAppConversation", entityId: c.id, metadata: { from: c.leadStage, to, reason: "rfq_closed" } });
      out.push({ ...c, leadStage: to });
    } else {
      out.push({ ...c, leadStage: to ? await advanceStage(c, to, "rfq") : c.leadStage });
    }
  }
  return out;
}

const setSchema = z.object({
  stage: z.enum(LEAD_STAGES).optional(),
  followUpAt: z.coerce.date().nullable().optional(),
}).strict().refine((v) => v.stage !== undefined || v.followUpAt !== undefined, "Send a stage or a follow-up date");

/** Staff override: any stage, plus an optional follow-up reminder (nothing is sent to the customer). */
export async function setLeadStage(adminId, conversationId, input) {
  const p = setSchema.parse(input ?? {});
  const existing = await prisma.whatsAppConversation.findUnique({ where: { id: conversationId }, select: { id: true, leadStage: true } });
  if (!existing) throw notFound("Conversation not found");
  const row = await prisma.whatsAppConversation.update({
    where: { id: conversationId },
    data: {
      ...(p.stage ? { leadStage: p.stage, leadStageAt: new Date() } : {}),
      ...(p.followUpAt !== undefined ? { followUpAt: p.followUpAt } : {}),
    },
  });
  await recordEvent({ eventType: "whatsapp.lead_stage", actorId: adminId, entityType: "WhatsAppConversation", entityId: conversationId, metadata: { from: existing.leadStage, to: row.leadStage, reason: "staff", followUpAt: row.followUpAt } });
  return row;
}
