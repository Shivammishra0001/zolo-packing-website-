// Database side of templates: Meta review state per name+language (synced
// from Kapso) and the admin's on/off switch per template. The one question the
// notification engine asks is sendableLanguage(): which approved, enabled
// version may we use for this customer?

import { prisma } from "../../lib/prisma.mjs";
import { conflict, notFound } from "../../lib/http.mjs";
import { recordEvent } from "../events.mjs";
import { findBusinessAccountId, listTemplates } from "./kapso-templates.mjs";
import { DRAFT, TEMPLATES, templateByName } from "./registry/index.mjs";

export const APPROVED = "APPROVED";
export const NOT_SUBMITTED = "NOT_SUBMITTED";
const FALLBACK_LANGUAGE = "en";

/** Upserts the Meta status of every registry version. Never touches `enabled`. */
export async function storeTemplateStatuses(atMeta, now = new Date()) {
  const remote = new Map(atMeta.map((t) => [`${t.name}|${t.language}`, t]));
  let changed = 0;
  for (const t of TEMPLATES) {
    for (const language of Object.keys(t.languages)) {
      const r = remote.get(`${t.name}|${language}`);
      const data = {
        // Meta's category, not ours: Meta can file a UTILITY submission as MARKETING.
        category: r?.category ?? t.category,
        metaId: r?.id ?? null,
        status: r?.status ?? NOT_SUBMITTED,
        rejectedReason: r?.rejected_reason && r.rejected_reason !== "NONE" ? r.rejected_reason : null,
        qualityScore: r?.quality_score?.score ?? null,
        syncedAt: now,
      };
      await prisma.whatsAppTemplate.upsert({ where: { name_language: { name: t.name, language } }, create: { name: t.name, language, ...data }, update: data });
      changed += 1;
    }
  }
  return { versions: changed };
}

/** True when Meta holds any version of this template as MARKETING. */
export async function categoryIsMarketing(name) {
  return (await prisma.whatsAppTemplate.count({ where: { name, category: "MARKETING" } })) > 0;
}

/** Whether any version may be sent right now (APPROVED at Meta and enabled). */
export async function templateSendable(name) {
  return (await prisma.whatsAppTemplate.count({ where: { name, status: APPROVED, enabled: true } })) > 0;
}

/** Pulls the live status from Kapso/Meta and stores it. */
export async function syncTemplateStatuses() {
  const wabaId = await findBusinessAccountId();
  const atMeta = await listTemplates(wabaId);
  return storeTemplateStatuses(atMeta);
}

/**
 * The language to send `name` in, or null when no version may be sent.
 * Prefers the customer's language and falls back to English, but only ever
 * to a version that is APPROVED at Meta and enabled by the admin.
 */
export async function sendableLanguage(name, preferred = FALLBACK_LANGUAGE) {
  const rows = await prisma.whatsAppTemplate.findMany({ where: { name, status: APPROVED, enabled: true }, select: { language: true } });
  const languages = new Set(rows.map((r) => r.language));
  if (languages.has(preferred)) return preferred;
  if (languages.has(FALLBACK_LANGUAGE)) return FALLBACK_LANGUAGE;
  return null;
}

/** Turns a template on or off for every language. Drafts can never be enabled. */
export async function setTemplateEnabled(name, enabled, adminId) {
  const t = templateByName(name);
  if (!t) throw notFound("Template not found");
  if (enabled && t.status === DRAFT) throw conflict("This template's module is not built yet, so it cannot be enabled", "TEMPLATE_IS_DRAFT");
  const rows = await prisma.whatsAppTemplate.findMany({ where: { name } });
  if (enabled && !rows.some((r) => r.status === APPROVED)) throw conflict("No version of this template is approved by Meta yet", "TEMPLATE_NOT_APPROVED");
  await prisma.whatsAppTemplate.updateMany({ where: { name }, data: { enabled, updatedById: adminId } });
  await recordEvent({ eventType: enabled ? "whatsapp.template_enabled" : "whatsapp.template_disabled", actorId: adminId, entityType: "WhatsAppTemplate", entityId: name, metadata: { name } });
  return { name, enabled };
}

/** Registry definitions joined with their stored state, for the admin UI. */
export async function listTemplateStates() {
  const rows = await prisma.whatsAppTemplate.findMany();
  const state = new Map(rows.map((r) => [`${r.name}|${r.language}`, r]));
  return TEMPLATES.map((t) => {
    const versions = Object.keys(t.languages).map((language) => {
      const r = state.get(`${t.name}|${language}`);
      return { language, status: r?.status ?? NOT_SUBMITTED, rejectedReason: r?.rejectedReason ?? null, metaId: r?.metaId ?? null, syncedAt: r?.syncedAt ?? null };
    });
    const enabled = Object.keys(t.languages).some((l) => state.get(`${t.name}|${l}`)?.enabled);
    return { key: t.key, name: t.name, module: t.module, category: t.category, status: t.status, event: t.event, enabled, versions };
  });
}
