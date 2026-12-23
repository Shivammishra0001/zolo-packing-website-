// Centralised customer notification service.
//
//   business event (post-commit)
//     → dispatch()
//       → Admin notification settings  (channel on/off + per-event matrix)
//       → Customer preferences         (WhatsApp/SMS opt-in; marketing opt-out)
//       → providers: InApp (Notification row) / Email / WhatsApp / SMS (stub)
//       → NotificationDelivery row per channel with the real outcome
//
// Rules: the admin settings are the master switch — a disabled channel can
// never be used. Transactional events (orders, payments, quotations) are
// mandatory and ignore the marketing opt-out; WhatsApp/SMS additionally
// require the customer's opt-in. Nothing here ever throws to the caller.
import { prisma } from "../lib/prisma.mjs";
import { notify, notifyRoles } from "./events.mjs";
import { getNotificationSettings } from "./settings.mjs";
import { templateByKey } from "./whatsapp-templates/registry/index.mjs";

export const NOTIFICATION_EVENTS = [
  { key: "CUSTOMER_REGISTRATION", label: "Customer registration", mandatory: true },
  { key: "ORDER_CREATED", label: "Order created", mandatory: true },
  { key: "ORDER_CONFIRMED", label: "Order confirmed", mandatory: true },
  { key: "ORDER_STATUS_CHANGED", label: "Order status changed", mandatory: true },
  { key: "QUOTATION_CREATED", label: "Quotation created", mandatory: true },
  { key: "QUOTATION_UPDATED", label: "Quotation updated", mandatory: true },
  { key: "QUOTATION_ACCEPTED", label: "Quotation accepted", mandatory: true },
  { key: "PAYMENT_REQUEST", label: "Payment request", mandatory: true },
  { key: "PAYMENT_RECEIVED", label: "Payment received", mandatory: true },
  { key: "PAYMENT_FAILED", label: "Payment failed / rejected", mandatory: true },
  { key: "SHIPMENT_DISPATCHED", label: "Shipment dispatched", mandatory: true },
  { key: "SHIPMENT_IN_TRANSIT", label: "Shipment in transit", mandatory: true },
  { key: "ORDER_DELIVERED", label: "Order delivered", mandatory: true },
  { key: "REFUND_UPDATE", label: "Refund / payment update", mandatory: true },
  { key: "STARTUP_HAND_UPDATE", label: "Zolo Marketplace application", mandatory: true },
  { key: "PROMOTION", label: "Offers & news (marketing)", mandatory: false },
];

const EVENT_BY_KEY = Object.fromEntries(NOTIFICATION_EVENTS.map((e) => [e.key, e]));

/** Default channel matrix when the admin has not customised an event. */
export function defaultChannels(eventKey) {
  if (eventKey === "PROMOTION") return { email: true, whatsapp: false, sms: false, inApp: false };
  return { email: true, whatsapp: true, sms: false, inApp: true };
}

/** Effective channel matrix (defaults merged with admin overrides) — for the admin UI. */
export function effectiveMatrix(eventMatrix = {}) {
  const out = {};
  for (const e of NOTIFICATION_EVENTS) out[e.key] = { ...defaultChannels(e.key), ...(eventMatrix[e.key] ?? {}) };
  return out;
}

async function recordSkipped({ channel, provider, recipient, messageType, entityType, entityId, userId, subject, body, reason, templateName = null }) {
  try {
    const d = await prisma.notificationDelivery.create({
      data: { channel, provider, recipient: recipient || "unconfigured", messageType, entityType, entityId, userId, subject, body, status: "SKIPPED", error: reason, templateName },
    });
    return { status: "SKIPPED", error: reason, deliveryId: d.id };
  } catch {
    return { status: "SKIPPED", error: reason, deliveryId: null };
  }
}

/**
 * WhatsApp for one customer event. An approved, enabled template is used when
 * there is one. Otherwise free-form text, which Meta only accepts inside the
 * customer's 24-hour service window — and, like templates, only to approved
 * test numbers while the assistant is in test mode.
 */
async function sendCustomerWhatsApp({ user, base, title, fullBody, whatsappTemplate, waTemplate }) {
  const skip = (reason) => recordSkipped({ ...base, templateName: waTemplate, channel: "whatsapp", provider: "none", recipient: user.phone, body: fullBody, reason });
  const { templateSendable } = await import("./whatsapp-templates/store.mjs");
  if (whatsappTemplate && waTemplate && (await templateSendable(waTemplate))) {
    const { queueTemplate } = await import("./whatsapp-notify/queue.mjs");
    return queueTemplate({ ...whatsappTemplate, userId: user.id });
  }
  const { sendWhatsApp, toWhatsAppNumber } = await import("./whatsapp.mjs");
  const { getBotSettings, serviceWindowOpen } = await import("./whatsapp-bot.mjs");
  const to = toWhatsAppNumber(user.phone);
  const noTemplate = whatsappTemplate ? "the template is not approved and enabled yet" : "no template exists for this event";
  if (!(await serviceWindowOpen(to))) return skip(`Outside the 24-hour WhatsApp window and ${noTemplate}`);
  const bot = await getBotSettings();
  if (bot.testMode && !bot.testNumbers.includes(to)) return skip("Test mode: recipient is not an approved test number");
  return sendWhatsApp({ ...base, to: user.phone, body: `${title}\n\n${fullBody}` });
}

/**
 * Dispatch a customer notification for a business event.
 *
 * @param {object} p
 * @param {string} p.event       one of NOTIFICATION_EVENTS keys
 * @param {string} p.userId      the customer
 * @param {string} p.title       short title (in-app title / email subject)
 * @param {string} p.body        plain-text body
 * @param {string} [p.html]      optional email HTML body
 * @param {string} [p.link]      optional URL appended to email/WhatsApp
 * @param {boolean} [p.skipInApp] when the caller already wrote the in-app row
 * @param {object} [p.whatsappTemplate] { key, entityType, entityId } — the
 *   registry template and the exact record it announces. WhatsApp then uses
 *   the approved template (verified against that record) instead of text.
 *   Without it, free-form WhatsApp text is only sent inside the customer's
 *   24-hour service window, because Meta rejects it outside.
 */
export async function dispatch({ event, userId, title, body, html = null, link = null, entityType = null, entityId = null, skipInApp = false, whatsappTemplate = null }) {
  const result = { event, inApp: null, email: null, whatsapp: null, sms: null };
  try {
    const def = EVENT_BY_KEY[event];
    if (!def) { result.error = `Unknown notification event ${event}`; return result; }
    const s = await getNotificationSettings();
    const channels = { ...defaultChannels(event), ...(s.eventMatrix?.[event] ?? {}) };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, phone: true, firstName: true, isActive: true, preferences: true },
    });
    if (!user || !user.isActive) { result.error = "Customer not found or inactive"; return result; }
    const prefs = user.preferences && typeof user.preferences === "object" ? user.preferences : {};
    // Marketing respects the customer's opt-out; transactional events do not.
    const marketingOptedOut = !def.mandatory && prefs.promotions === false;
    const fullBody = link ? `${body}\n\n${link}` : body;
    const base = { messageType: event, entityType, entityId, userId: user.id };
    // A WhatsApp skip names the template it held back, so the log shows it.
    const waTemplate = whatsappTemplate ? templateByKey(whatsappTemplate.key)?.name ?? null : null;

    // In-app
    if (!skipInApp && s.inAppEnabled && channels.inApp && !marketingOptedOut) {
      await notify({ userId: user.id, type: event.toLowerCase(), title, body, entityType, entityId });
      result.inApp = { status: "SENT" };
    }

    // Email
    if (channels.email && !marketingOptedOut) {
      if (!s.emailEnabled) result.email = await recordSkipped({ ...base, channel: "email", provider: "none", recipient: user.email, subject: title, body: fullBody, reason: "Email channel disabled by admin" });
      else {
        const { sendMail, wrap, esc } = await import("./email.mjs");
        const greeting = user.firstName ? `Hi ${esc(user.firstName)},` : "Hello,";
        result.email = await sendMail({
          ...base, to: user.email, subject: title,
          text: `${user.firstName ? `Hi ${user.firstName},\n\n` : ""}${fullBody}\n\n— Zolo Packaging`,
          html: html ?? wrap(title, `<p>${greeting}</p><p style="white-space:pre-wrap">${esc(body)}</p>${link ? `<p><a href="${esc(link)}" style="display:inline-block;background:#f97316;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Open</a></p>` : ""}`),
        });
      }
    }

    // WhatsApp — needs the admin channel AND the customer's opt-in (default on).
    if (channels.whatsapp && !marketingOptedOut) {
      if (!s.whatsappEnabled) result.whatsapp = await recordSkipped({ ...base, templateName: waTemplate, channel: "whatsapp", provider: "none", recipient: user.phone, body: fullBody, reason: "WhatsApp channel disabled by admin" });
      else if (prefs.whatsapp === false) result.whatsapp = await recordSkipped({ ...base, templateName: waTemplate, channel: "whatsapp", provider: "none", recipient: user.phone, body: fullBody, reason: "Customer opted out of WhatsApp" });
      else result.whatsapp = await sendCustomerWhatsApp({ user, base, title, fullBody, whatsappTemplate, waTemplate });
    }

    // SMS — provider abstraction: no SMS provider is integrated, so this is
    // recorded as SKIPPED with the honest reason (never faked).
    if (channels.sms && !marketingOptedOut && s.smsEnabled && prefs.sms === true) {
      result.sms = await recordSkipped({ ...base, channel: "sms", provider: "none", recipient: user.phone, body: fullBody, reason: "SMS provider not configured" });
    }
  } catch (e) {
    console.error(`[notify] dispatch ${event} failed:`, e.message);
    result.error = e.message;
  }
  return result;
}

/**
 * Alert the admin team (in-app to admin roles + email to the configured admin
 * inbox). Used for payment submissions and other events needing review.
 */
export async function dispatchToAdmins({ type, title, body, link = null, entityType = null, entityId = null }) {
  try {
    await notifyRoles(["admin", "operations_admin", "finance_admin"], { type, title, body, entityType, entityId });
    const s = await getNotificationSettings();
    if (s.emailEnabled && s.email.adminEmail) {
      const { sendMail, wrap, esc } = await import("./email.mjs");
      await sendMail({
        to: s.email.adminEmail, subject: title,
        text: `${body}${link ? `\n\n${link}` : ""}`,
        html: wrap(title, `<p style="white-space:pre-wrap">${esc(body)}</p>${link ? `<p><a href="${esc(link)}">Open in admin</a></p>` : ""}`),
        messageType: type, entityType, entityId,
      });
    }
  } catch (e) {
    console.error(`[notify] admin alert ${type} failed:`, e.message);
  }
}
