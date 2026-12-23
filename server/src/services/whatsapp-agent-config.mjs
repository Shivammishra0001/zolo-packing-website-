// The assistant's admin-controlled configuration: instructions, the sales
// policy (the only discounts or terms it may mention) and the escalation rules
// (what always goes to a person).
//
// Every publish creates an immutable WhatsAppAgentVersion and copies it into
// WhatsAppBotSetting, which is what the bot reads on each turn. Rolling back is
// activating an older version — history is never edited.
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { notFound } from "../lib/http.mjs";
import { recordEvent } from "./events.mjs";

export const TICKET_CATEGORIES = ["ORDER_STATUS", "DELIVERY", "WRONG_ITEM", "DAMAGED", "BILLING", "PRODUCT_COMPLAINT", "CANCELLATION", "REFUND", "PAYMENT_DISPUTE", "OTHER"];

/** Used until an admin publishes a version. Problems with money or goods go to a person. */
export const DEFAULT_ESCALATION = Object.freeze({
  categories: ["DELIVERY", "WRONG_ITEM", "DAMAGED", "BILLING", "PRODUCT_COMPLAINT", "REFUND", "PAYMENT_DISPUTE"],
  keywords: ["consumer court", "legal action", "lawyer", "police", "fraud", "scam", "chargeback", "cheated", "dhokha", "धोखा", "धोखाधड़ी", "वकील"],
  discountRequests: true,
});

const MAX_TEXT = 4000;

const escalationSchema = z.object({
  categories: z.array(z.enum(TICKET_CATEGORIES)).max(TICKET_CATEGORIES.length),
  keywords: z.array(z.string().trim().min(2).max(60)).max(60),
  discountRequests: z.boolean(),
}).strict();

const publishSchema = z.object({
  instructions: z.string().trim().max(MAX_TEXT).nullable().optional(),
  salesPolicy: z.string().trim().max(MAX_TEXT).nullable().optional(),
  escalation: escalationSchema.optional(),
  note: z.string().trim().max(200).nullable().optional(),
}).strict();

/** A stored escalation value, or the default when it is missing or malformed. */
export function escalationOf(value) {
  const parsed = escalationSchema.safeParse(value);
  return parsed.success ? parsed.data : { ...DEFAULT_ESCALATION };
}

/** What the bot uses this turn, from the settings row it already loaded. */
export function activeConfig(bot) {
  return {
    instructions: bot?.instructions || null,
    salesPolicy: bot?.salesPolicy || null,
    escalation: escalationOf(bot?.escalation),
    version: bot?.activeVersion ?? null,
  };
}

const normalise = (s) => String(s ?? "").toLowerCase().normalize("NFC");

/** The first escalation keyword the customer used, or null. Whole-phrase match, case-insensitive. */
export function escalationKeyword(message, escalation) {
  const text = ` ${normalise(message).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return escalation.keywords.find((k) => text.includes(` ${normalise(k).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `)) ?? null;
}

// An explicit ask for a lower price than the catalogue shows ("best price" is
// not one: the tier price answers it). Beyond the tiers is the sales team's call.
const DISCOUNT_WORDS = /discount|\bdiscnt|\boff\s+de|reduce\s+(the\s+)?(price|rate)|kam\s+(kar|kr|ho)|rate\s+kam|price\s+kam|sasta\s+(kar|kr|do)|negotia|bargain|छूट|डिस्काउंट|कम\s*(कर|हो)/i;
export const asksForDiscount = (message) => DISCOUNT_WORDS.test(String(message ?? ""));

export async function getAgentConfig() {
  const [bot, versions] = await Promise.all([
    prisma.whatsAppBotSetting.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } }),
    prisma.whatsAppAgentVersion.findMany({ orderBy: { version: "desc" }, take: 50 }),
  ]);
  return { active: activeConfig(bot), versions, defaults: { escalation: DEFAULT_ESCALATION }, ticketCategories: TICKET_CATEGORIES };
}

async function applyVersion(tx, adminId, row) {
  await tx.whatsAppBotSetting.upsert({
    where: { id: "default" },
    update: { instructions: row.instructions, salesPolicy: row.salesPolicy, escalation: row.escalation, activeVersion: row.version, updatedById: adminId },
    create: { id: "default", instructions: row.instructions, salesPolicy: row.salesPolicy, escalation: row.escalation, activeVersion: row.version, updatedById: adminId },
  });
}

/**
 * Publish a new version. Fields left out keep their current value, so an admin
 * editing only the sales policy does not wipe the instructions.
 */
export async function publishVersion(adminId, input) {
  const p = publishSchema.parse(input ?? {});
  const row = await prisma.$transaction(async (tx) => {
    const bot = await tx.whatsAppBotSetting.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } });
    const current = activeConfig(bot);
    const last = await tx.whatsAppAgentVersion.findFirst({ orderBy: { version: "desc" }, select: { version: true } });
    const created = await tx.whatsAppAgentVersion.create({
      data: {
        version: (last?.version ?? 0) + 1,
        instructions: p.instructions !== undefined ? p.instructions || null : current.instructions,
        salesPolicy: p.salesPolicy !== undefined ? p.salesPolicy || null : current.salesPolicy,
        escalation: p.escalation ?? current.escalation,
        note: p.note || null,
        createdById: adminId,
      },
    });
    await applyVersion(tx, adminId, created);
    return created;
  });
  await recordEvent({ eventType: "whatsapp.agent.published", actorId: adminId, entityType: "WhatsAppAgentVersion", entityId: row.id, metadata: { version: row.version } });
  return getAgentConfig();
}

/** Roll back (or forward) to an existing version. */
export async function activateVersion(adminId, version) {
  const n = z.coerce.number().int().min(1).parse(version);
  const row = await prisma.whatsAppAgentVersion.findUnique({ where: { version: n } });
  if (!row) throw notFound("Version not found");
  await prisma.$transaction((tx) => applyVersion(tx, adminId, row));
  await recordEvent({ eventType: "whatsapp.agent.activated", actorId: adminId, entityType: "WhatsAppAgentVersion", entityId: row.id, metadata: { version: row.version } });
  return getAgentConfig();
}
