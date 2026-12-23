// Admin → WhatsApp notifications: what the dashboard reads and the few actions
// it may take. Everything is derived from the template registry, the stored
// Meta state (WhatsAppTemplate) and the NotificationDelivery log — no counts
// are kept separately, so nothing here can drift from what actually happened.
import { prisma } from "../../lib/prisma.mjs";
import { conflict, notFound } from "../../lib/http.mjs";
import { recordEvent } from "../events.mjs";
import { MODULE_LABELS, templateByName } from "../whatsapp-templates/registry/index.mjs";
import { renderPreview } from "../whatsapp-templates/payload.mjs";
import { listTemplateStates } from "../whatsapp-templates/store.mjs";
import { retryDelivery } from "./queue.mjs";

const USAGE_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

/** Per-template delivery counts by status over the usage window. */
async function usageByTemplate(now) {
  const since = new Date(now.getTime() - USAGE_WINDOW_DAYS * DAY_MS);
  const rows = await prisma.notificationDelivery.groupBy({
    by: ["templateName", "status"],
    where: { channel: "whatsapp", templateName: { not: null }, createdAt: { gte: since } },
    _count: { _all: true },
  });
  const usage = new Map();
  for (const r of rows) {
    const counts = usage.get(r.templateName) ?? {};
    usage.set(r.templateName, { ...counts, [r.status]: r._count._all });
  }
  return usage;
}

/** Registry + Meta state + previews + 30-day usage, grouped for the UI. */
export async function templateOverview(now = new Date()) {
  const [states, usage] = await Promise.all([listTemplateStates(), usageByTemplate(now)]);
  const templates = states.map((s) => {
    const t = templateByName(s.name);
    return {
      ...s,
      moduleLabel: MODULE_LABELS[s.module] ?? s.module,
      purpose: t.purpose ?? null,
      versions: s.versions.map((v) => ({ ...v, preview: renderPreview(t, v.language) })),
      usage: usage.get(s.name) ?? {},
    };
  });
  return { templates, usageWindowDays: USAGE_WINDOW_DAYS };
}

/**
 * Puts a FAILED template delivery back on the queue. Anything else is refused:
 * re-sending a message that already went out would notify the customer twice.
 */
export async function retryFailedDelivery(id, adminId) {
  const row = await prisma.notificationDelivery.findUnique({ where: { id }, select: { id: true, status: true, templateName: true, channel: true } });
  if (!row || row.channel !== "whatsapp" || !row.templateName) throw notFound("Delivery not found");
  if (row.status !== "FAILED") throw conflict("Only failed deliveries can be retried", "DELIVERY_NOT_FAILED");
  const updated = await retryDelivery(id);
  await recordEvent({ eventType: "whatsapp.delivery_retried", actorId: adminId, entityType: "NotificationDelivery", entityId: id, metadata: { templateName: row.templateName } });
  return { id: updated.id, status: updated.status };
}

/**
 * Consent at a glance. Counts only — never a list of people — so the page
 * shows how far notifications can reach without exposing anyone's number.
 */
export async function consentSummary() {
  const customers = { role: "buyer", isActive: true };
  const withPhone = { ...customers, phone: { not: null } };
  const [total, reachable, optedOut, recorded, marketing, bySource] = await Promise.all([
    prisma.user.count({ where: customers }),
    prisma.user.count({ where: withPhone }),
    prisma.user.count({ where: { ...customers, preferences: { path: ["whatsapp"], equals: false } } }),
    prisma.user.count({ where: { ...customers, whatsappConsentAt: { not: null } } }),
    prisma.user.count({ where: { ...customers, marketingConsentAt: { not: null } } }),
    prisma.user.groupBy({ by: ["whatsappConsentSource"], where: { ...customers, whatsappConsentAt: { not: null } }, _count: { _all: true } }),
  ]);
  return {
    customers: total,
    withPhone: reachable,
    optedOut,
    consentRecorded: recorded,
    marketingOptIn: marketing,
    bySource: Object.fromEntries(bySource.map((r) => [r.whatsappConsentSource ?? "unknown", r._count._all])),
  };
}
