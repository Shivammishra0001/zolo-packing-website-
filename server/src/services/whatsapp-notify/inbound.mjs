// Deterministic handling of two kinds of customer message, decided in code
// before any AI sees them:
//   • opt-out keywords (STOP …) — always honoured, even when the assistant is
//     off, because consent must never depend on a model or a feature switch;
//   • taps on a template's quick-reply button — routed to the workflow the
//     button names (today: "handoff" to a person).

import { prisma } from "../../lib/prisma.mjs";
import { recordEvent } from "../events.mjs";
import { TEMPLATES } from "../whatsapp-templates/registry/index.mjs";

const OPT_OUT_WORDS = new Set(["stop", "unsubscribe", "stop all", "opt out", "optout", "बंद", "बंद करें", "बंद करो"]);

export const OPT_OUT_CONFIRMATION =
  "You will no longer receive WhatsApp updates from Zolo Packaging. You can turn them back on anytime in your account settings.\n\n" +
  "अब आपको Zolo Packaging से WhatsApp updates नहीं मिलेंगे। आप इन्हें कभी भी अपने अकाउंट की settings में फिर से चालू कर सकते हैं।";

export const HANDOFF_CONFIRMATION =
  "Thank you. Our team will reply to you here shortly.\n\nधन्यवाद। हमारी टीम जल्द ही यहीं आपको जवाब देगी।";

/** Quick-reply button text (any language) → the action it stands for. */
const BUTTON_ACTIONS = new Map(
  TEMPLATES.flatMap((t) => Object.values(t.languages).flatMap((v) => (v.buttons || []).filter((b) => b.type === "QUICK_REPLY" && b.action).map((b) => [b.text.trim().toLowerCase(), b.action]))),
);

const BUTTON_TYPES = new Set(["button", "interactive"]);

/** "opt_out" | "handoff" | null for one stored inbound message ({ type, body }). */
export function inboundIntent(message) {
  const raw = String(message?.body ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (OPT_OUT_WORDS.has(keywordOf(raw))) return "opt_out";
  if (BUTTON_TYPES.has(message.type)) return BUTTON_ACTIONS.get(raw) ?? null;
  return null;
}

/** "STOP!", "Stop." and "please stop" all reduce to "stop". Letters (any script) only. */
function keywordOf(text) {
  const words = text.replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const trimmed = words[0] === "please" ? words.slice(1) : words;
  return trimmed.join(" ");
}

/** Every stored form of a WhatsApp number on User.phone (10-digit Indian, or full digits). */
function phoneForms(waNumber) {
  const digits = String(waNumber ?? "").replace(/\D/g, "");
  if (!digits) return [];
  const forms = new Set([digits, `+${digits}`]);
  if (/^91\d{10}$/.test(digits)) forms.add(digits.slice(2));
  return [...forms];
}

/**
 * Records the opt-out on every customer account that holds this number —
 * templates are addressed by User.phone, so that is what must be switched
 * off, whatever account (if any) the chat happens to be linked to. No
 * WhatsApp notifications and no marketing from now on. Idempotent, so a
 * webhook retry can safely run it again. Returns how many accounts changed.
 */
export async function applyOptOut(waNumber) {
  const forms = phoneForms(waNumber);
  if (!forms.length) return 0;
  const users = await prisma.user.findMany({ where: { phone: { in: forms } }, select: { id: true, preferences: true } });
  for (const user of users) {
    const prefs = user.preferences && typeof user.preferences === "object" ? user.preferences : {};
    await prisma.user.update({
      where: { id: user.id },
      data: {
        preferences: { ...prefs, whatsapp: false, promotions: false },
        whatsappConsentAt: null,
        whatsappConsentSource: "whatsapp_stop",
        marketingConsentAt: null,
        marketingConsentSource: "whatsapp_stop",
      },
    });
    await recordEvent({ eventType: "whatsapp.opt_out", actorId: user.id, entityType: "User", entityId: user.id, metadata: { via: "whatsapp_keyword" } });
  }
  return users.length;
}
