// Per-customer memory for the WhatsApp assistant.
//
// Two kinds, both scoped to ONE conversation (one WhatsApp number) and never
// shared across customers:
//   - the requirement profile: what the customer said about their business and
//     packaging need. The model proposes values; a value is kept only when its
//     words appear in the customer's own messages, so the model cannot plant a
//     city, budget or quantity the customer never gave.
//   - open items read live from the database: this customer's RFQs, support
//     tickets, waste quotes and past orders (only when the number belongs to
//     their account).
// The profile is cleared when the customer opts out, by an admin, or after
// MEMORY_RETENTION_DAYS without contact.
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.mjs";
import { notFound } from "../lib/http.mjs";
import { recordEvent } from "./events.mjs";

export const CUSTOMER_TYPES = ["retail", "manufacturer", "wholesaler", "retailer", "ecommerce", "restaurant", "startup", "other"];
/** Requirement fields the assistant may remember. Anything else the model returns is dropped. */
export const PROFILE_FIELDS = ["name", "business", "customerType", "product", "size", "quantity", "material", "printing", "budget", "city", "pincode", "timeline"];
const MAX_VALUE = 80;
const MIN_GROUNDED_SHARE = 0.6;
const DAY_MS = 86_400_000;
export const MEMORY_RETENTION_DAYS = Number(process.env.WHATSAPP_MEMORY_DAYS) || 180;
const OPEN_ITEMS = 3;

const LABEL = {
  name: "name", business: "business", customerType: "customer type", product: "packaging needed", size: "size", quantity: "quantity",
  material: "material", printing: "printing/branding", budget: "budget", city: "city", pincode: "pincode", timeline: "needed by",
};

const tokens = (s) => String(s ?? "").toLowerCase().normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? [];

/** True when most of the value's words (and every number in it) appear in what the customer wrote. */
export function groundedIn(value, customerText) {
  const said = new Set(tokens(customerText));
  const words = tokens(value).filter((w) => w.length >= 2 || /\d/.test(w));
  if (!words.length) return false;
  if (words.some((w) => /\d/.test(w) && !said.has(w))) return false;
  return words.filter((w) => said.has(w)).length / words.length >= MIN_GROUNDED_SHARE;
}

/**
 * Merge the model's proposed facts into the stored profile. Returns the new
 * profile (a fresh object) and the keys that changed.
 */
export function mergeProfile(current, proposed, customerText) {
  const next = { ...(current && typeof current === "object" ? current : {}) };
  const changed = [];
  for (const key of PROFILE_FIELDS) {
    const raw = proposed?.[key];
    if (typeof raw !== "string") continue;
    const value = raw.trim().replace(/\s+/g, " ").slice(0, MAX_VALUE);
    if (!value || /^(none|null|unknown|n\/a|-)$/i.test(value)) continue;
    // A classification, not a quote: only the fixed list is accepted.
    const ok = key === "customerType" ? CUSTOMER_TYPES.includes(value.toLowerCase()) : groundedIn(value, customerText);
    if (!ok) continue;
    const stored = key === "customerType" ? value.toLowerCase() : value;
    if (next[key] !== stored) { next[key] = stored; changed.push(key); }
  }
  return { profile: next, changed };
}

/** The stored profile, or {} once it has passed the retention period. */
export function liveProfile(conversation, now = Date.now()) {
  const p = conversation?.profile;
  if (!p || typeof p !== "object") return {};
  const at = conversation.profileUpdatedAt ? new Date(conversation.profileUpdatedAt).getTime() : 0;
  return now - at > MEMORY_RETENTION_DAYS * DAY_MS ? {} : p;
}

export async function rememberFacts(conversation, proposed, customerText) {
  const { profile, changed } = mergeProfile(liveProfile(conversation), proposed, customerText);
  if (!changed.length) return { profile, changed };
  await prisma.whatsAppConversation.update({ where: { id: conversation.id }, data: { profile, profileUpdatedAt: new Date() } });
  return { profile, changed };
}

/** Opt-out ("STOP"): forget every requirement and follow-up kept for this number. */
export async function forgetPhone(phone) {
  await prisma.whatsAppConversation.updateMany({ where: { phone }, data: { profile: Prisma.DbNull, profileUpdatedAt: null, followUpAt: null } });
}

export async function clearProfile(adminId, conversationId) {
  const found = await prisma.whatsAppConversation.findUnique({ where: { id: conversationId }, select: { id: true } });
  if (!found) throw notFound("Conversation not found");
  await prisma.whatsAppConversation.update({ where: { id: conversationId }, data: { profile: Prisma.DbNull, profileUpdatedAt: null } });
  await recordEvent({ eventType: "whatsapp.memory_cleared", actorId: adminId, entityType: "WhatsAppConversation", entityId: conversationId });
  return { cleared: true };
}

const lower = (s) => String(s).replace(/_/g, " ").toLowerCase();

/** This customer's open RFQs, tickets, waste quotes and recent orders, as short lines. */
async function openItems(conversation) {
  const { id, userId } = conversation;
  const [rfqs, tickets, waste, orders] = await Promise.all([
    userId ? prisma.rfq.findMany({ where: { userId, status: { in: ["SUBMITTED", "UNDER_REVIEW", "QUOTED"] } }, orderBy: { createdAt: "desc" }, take: OPEN_ITEMS, select: { rfqNumber: true, status: true } }) : [],
    prisma.supportTicket.findMany({ where: { conversationId: id, status: { in: ["OPEN", "IN_PROGRESS"] } }, orderBy: { createdAt: "desc" }, take: OPEN_ITEMS, select: { ticketNumber: true, category: true, status: true } }),
    prisma.wasteQuote.findMany({ where: { conversationId: id, status: { in: ["NEEDS_INFO", "QUOTED", "AWAITING_LOCATION", "AWAITING_ADDRESS", "AWAITING_SLOT", "SCHEDULED"] } }, orderBy: { createdAt: "desc" }, take: 1, select: { quoteNumber: true, status: true } }),
    userId ? prisma.order.findMany({ where: { userId }, orderBy: { placedAt: "desc" }, take: 2, select: { orderNumber: true, status: true, items: { take: 2, select: { productName: true } } } }) : [],
  ]);
  return [
    ...rfqs.map((r) => `quotation request ${r.rfqNumber}: ${r.status === "QUOTED" ? "quotation sent" : "with the sales team"}`),
    ...tickets.map((t) => `support ticket ${t.ticketNumber} (${lower(t.category)}): ${lower(t.status)}`),
    ...waste.map((w) => `waste pickup ${w.quoteNumber}: ${lower(w.status)}`),
    ...orders.map((o) => `past order ${o.orderNumber} (${lower(o.status)}): ${o.items.map((i) => i.productName).join(", ")}`),
  ];
}

/**
 * The memory section of the assistant's context, or null when there is
 * nothing to remember. Read fresh every turn.
 */
export async function memorySection(conversation) {
  if (!conversation?.id) return null;
  const profile = liveProfile(conversation);
  const facts = PROFILE_FIELDS.filter((k) => profile[k]).map((k) => `${LABEL[k]}: ${profile[k]}`);
  const items = await openItems(conversation);
  if (!facts.length && !items.length) return null;
  return [
    facts.length ? `What this customer already told us (use it; do not ask again): ${facts.join("; ")}.` : null,
    items.length ? `This customer's own records: ${items.join("; ")}.` : null,
  ].filter(Boolean).join("\n");
}
