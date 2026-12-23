// The consent record. preferences.whatsapp / preferences.promotions remain the
// switches dispatch() already reads; these columns record WHEN and WHERE the
// customer last chose, which Meta's opt-in policy requires us to be able to show.
//
// Policy (approved by the owner, 18 Dec 2026):
//   • order/payment/service updates: sent unless the customer turned WhatsApp off;
//   • offers (MARKETING): only with an explicit opt-in (marketingConsentAt set).

export const CONSENT_SOURCES = Object.freeze(["registration", "checkout", "settings", "whatsapp_stop"]);

/** User data fields to write for a preferences patch made at `source`. */
export function consentFields(patch = {}, source, now = new Date()) {
  const data = {};
  if (typeof patch.whatsapp === "boolean") {
    data.whatsappConsentAt = patch.whatsapp ? now : null;
    data.whatsappConsentSource = source;
  }
  if (typeof patch.promotions === "boolean") {
    data.marketingConsentAt = patch.promotions ? now : null;
    data.marketingConsentSource = source;
  }
  return data;
}
