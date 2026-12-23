// WhatsApp — the WhatsAppProvider behind the notification service and the
// WhatsApp assistant. Providers: Meta Cloud API ("meta") or the Kapso proxy of
// the same API ("kapso").
//
// Contract (shared with email.mjs):
//   - Called ONLY after the relevant transaction has committed. A delivery
//     failure must never fail (or roll back) the business change.
//   - Never fakes success: without configured credentials the delivery is
//     recorded as SKIPPED and logged, not "sent".
//   - Every attempt leaves a NotificationDelivery row (channel "whatsapp").
//
// Configuration comes from Settings → Notifications → WhatsApp (PostgreSQL,
// token encrypted at rest) with server/.env as a fallback — see
// services/settings.mjs. This is a real integration: if it is not configured it
// says so; it never pretends a message was sent.
import { prisma } from "../lib/prisma.mjs";
import { getNotificationSettings, isWhatsAppConfigured } from "./settings.mjs";

const GRAPH_VERSION = "v20.0";

/** Indian numbers: keep digits, prefix 91 when a bare 10-digit mobile is given. */
export function toWhatsAppNumber(raw) {
  const d = String(raw ?? "").replace(/[^\d]/g, "");
  if (!d) return "";
  if (d.length === 10) return `91${d}`;
  return d;
}

function formatSpecs(specs = {}) {
  const parts = [];
  if (specs.dimensions) parts.push(`Size: ${specs.dimensions}`);
  if (specs.material) parts.push(`Material: ${specs.material}`);
  if (specs.color) parts.push(`Color: ${specs.color}`);
  if (specs.printing) parts.push(`Printing: ${specs.printing}`);
  return parts;
}

/** The owner-facing message body for a new RFQ. Plain text (Cloud API "text"). */
export function buildNewRfqMessage(rfq, { adminBaseUrl } = {}) {
  const customerName = [rfq.user?.firstName, rfq.user?.lastName].filter(Boolean).join(" ") || rfq.user?.email || "Customer";
  const lines = [
    "🔔 NEW ZOLO PACKAGING RFQ",
    "",
    `RFQ: ${rfq.rfqNumber}`,
    `Customer: ${customerName}`,
    ...(rfq.user?.phone ? [`Phone: +${rfq.user.phone.length === 10 ? "91 " : ""}${rfq.user.phone}`] : []),
    ...(rfq.user?.email ? [`Email: ${rfq.user.email}`] : []),
    "",
    `Products: ${rfq.items.length}`,
  ];
  rfq.items.forEach((item, i) => {
    lines.push("", `${i + 1}. ${item.productName}`, `Quantity: ${item.quantity.toLocaleString("en-IN")} ${item.unit || "pcs"}`);
    lines.push(...formatSpecs(item.specs));
  });
  const ship = [rfq.shipCity, rfq.shipState].filter(Boolean).join(", ");
  lines.push("", `Delivery: ${ship || "Not specified"}`);
  lines.push(`Requirement Sheet: ${rfq.files?.length ? `${rfq.files.length} file${rfq.files.length === 1 ? "" : "s"} attached` : "None"}`);
  if (adminBaseUrl) lines.push("", `View RFQ: ${adminBaseUrl}/admin/quotes/${encodeURIComponent(rfq.rfqNumber)}`);
  lines.push("", `Created: ${new Date(rfq.submittedAt ?? rfq.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}`);
  return lines.join("\n");
}

const KAPSO_GRAPH_VERSION = "v24.0";
const REQUEST_TIMEOUT_MS = 10_000;
/** Waits before retry 1 and retry 2. Only transient failures are retried. */
const RETRY_DELAYS_MS = [500, 1500];
const RETRYABLE_STATUS = new Set([409, 429, 500, 502, 503, 504]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

class WhatsAppApiError extends Error {
  constructor(message, { status = null, retryable = false } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

/**
 * Kapso API host (no path). HTTPS only; plain HTTP is accepted for a local
 * test double and nothing else, so a mis-set env var cannot send the API key
 * in clear text.
 */
export function kapsoBaseUrl(raw = process.env.KAPSO_API_BASE_URL) {
  const value = String(raw || "https://api.kapso.ai").trim().replace(/\/+$/, "");
  const url = new URL(value);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname))) {
    throw new WhatsAppApiError("KAPSO_API_BASE_URL must use https");
  }
  return value;
}

/** POST /{phone_number_id}/messages for either provider. */
function providerPost(w, message) {
  const payload = JSON.stringify(message);
  if (w.provider === "kapso") {
    return {
      url: `${kapsoBaseUrl()}/meta/whatsapp/${KAPSO_GRAPH_VERSION}/${encodeURIComponent(w.phoneNumberId)}/messages`,
      headers: { "X-API-Key": w.accessToken, "Content-Type": "application/json" },
      payload,
    };
  }
  return {
    url: `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(w.phoneNumberId)}/messages`,
    headers: { Authorization: `Bearer ${w.accessToken}`, "Content-Type": "application/json" },
    payload,
  };
}

async function postOnce({ url, headers, payload }, { expectId = true } = {}) {
  let res;
  try {
    res = await fetch(url, { method: "POST", headers, body: payload, redirect: "error", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (e) {
    throw new WhatsAppApiError(`WhatsApp API unreachable: ${e.message}`, { retryable: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = data?.error?.code ? ` (code ${data.error.code})` : "";
    throw new WhatsAppApiError(`${data?.error?.message || `WhatsApp API responded ${res.status}`}${code}`, { status: res.status, retryable: RETRYABLE_STATUS.has(res.status) });
  }
  if (expectId) {
    const id = data?.messages?.[0]?.id;
    if (!id) throw new WhatsAppApiError("WhatsApp API accepted the request but returned no message id");
    return id;
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Low-level send of any message object (text, template…) through the
 * configured provider (Meta Cloud API or the Kapso proxy). `message.to` is
 * normalised here. Retries transient failures (network, 409, 429, 5xx) twice;
 * a 4xx such as an expired 24-hour window fails at once. No bookkeeping — the
 * caller records the outcome. Never throws.
 * @returns {Promise<{status:"SENT"|"FAILED"|"SKIPPED", providerMessageId?:string|null, error?:string|null, retryable?:boolean}>}
 */
export async function deliverWhatsAppMessage(message) {
  const s = await getNotificationSettings();
  if (!isWhatsAppConfigured(s)) return { status: "SKIPPED", error: "WhatsApp provider not configured" };
  const recipient = toWhatsAppNumber(message?.to);
  if (!recipient) return { status: "SKIPPED", error: "No recipient number" };
  let request;
  try {
    request = providerPost(s.whatsapp, { messaging_product: "whatsapp", recipient_type: "individual", ...message, to: recipient });
  } catch (e) {
    return { status: "FAILED", error: e.message, retryable: false };
  }
  for (let attempt = 0; ; attempt += 1) {
    try {
      return { status: "SENT", providerMessageId: await postOnce(request), error: null };
    } catch (e) {
      if (!e.retryable || attempt >= RETRY_DELAYS_MS.length) return { status: "FAILED", error: String(e.message).slice(0, 500), retryable: Boolean(e.retryable) };
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
}

/** Plain-text send; see deliverWhatsAppMessage. Only valid inside the 24-hour window. */
export function deliverWhatsAppText({ to, body }) {
  return deliverWhatsAppMessage({ to, type: "text", text: { body: String(body ?? "").slice(0, 4096), preview_url: false } });
}

/**
 * Mark an inbound message read and show "typing…" to the customer while a
 * reply is prepared (WhatsApp clears it on send or after ~25 s). Best effort:
 * one attempt, never throws, never blocks the reply.
 */
export async function showTyping(wamid) {
  try {
    const s = await getNotificationSettings();
    if (!wamid || !isWhatsAppConfigured(s)) return false;
    await postOnce(providerPost(s.whatsapp, { messaging_product: "whatsapp", status: "read", message_id: wamid, typing_indicator: { type: "text" } }), { expectId: false });
    return true;
  } catch (e) {
    console.warn("[WhatsApp] typing indicator failed:", e.message);
    return false;
  }
}

/**
 * Send a WhatsApp text to any number. Records a NotificationDelivery and never
 * throws. `userId` links the delivery to the customer it was for.
 */
export async function sendWhatsApp({ to, body, messageType = "whatsapp", entityType = null, entityId = null, userId = null }) {
  const s = await getNotificationSettings();
  const configured = isWhatsAppConfigured(s);
  const recipient = toWhatsAppNumber(to);
  let delivery = null;
  try {
    delivery = await prisma.notificationDelivery.create({
      data: {
        channel: "whatsapp",
        provider: configured ? s.whatsapp.provider : "none",
        recipient: recipient || "unconfigured",
        messageType, entityType, entityId, userId,
        body: body ? String(body).slice(0, 4000) : null,
        status: "PENDING",
      },
    });
  } catch (e) {
    console.error("[WhatsApp] delivery bookkeeping failed:", e.message);
  }

  if (!recipient || !configured) {
    const reason = !recipient ? "No recipient number" : "WhatsApp provider not configured";
    console.log(`[WhatsApp] ${messageType} not sent (${reason})`);
    if (delivery) await prisma.notificationDelivery.update({ where: { id: delivery.id }, data: { status: "SKIPPED", error: reason } }).catch(() => {});
    return { status: "SKIPPED", error: reason, deliveryId: delivery?.id ?? null };
  }

  const result = await deliverWhatsAppText({ to: recipient, body });
  if (result.status === "SENT") {
    if (delivery) await prisma.notificationDelivery.update({ where: { id: delivery.id }, data: { status: "SENT", providerMessageId: result.providerMessageId, sentAt: new Date() } }).catch(() => {});
    return { status: "SENT", providerMessageId: result.providerMessageId, deliveryId: delivery?.id ?? null };
  }
  const error = result.error || "WhatsApp send failed";
  console.error(`[WhatsApp] ${messageType} FAILED:`, error);
  if (delivery) await prisma.notificationDelivery.update({ where: { id: delivery.id }, data: { status: "FAILED", error, failedAt: new Date() } }).catch(() => {});
  return { status: "FAILED", error, deliveryId: delivery?.id ?? null };
}

/** Admin "Test WhatsApp": really sends through the configured provider. */
export async function sendTestWhatsApp(to, { actorId = null } = {}) {
  const s = await getNotificationSettings();
  if (!isWhatsAppConfigured(s)) return { status: "SKIPPED", error: "WhatsApp is not configured — save the provider, phone number id and access token first." };
  return sendWhatsApp({
    to,
    body: "✅ Zolo Packaging — WhatsApp test message. If you received this, notifications are working.",
    messageType: "settings.whatsapp.test",
    entityType: "NotificationSetting",
    entityId: "default",
    userId: actorId,
  });
}

/**
 * Notify the owner about a newly submitted RFQ (sent to the business number).
 * Never throws — the RFQ is already committed and must stay successful.
 */
export async function sendNewRfqNotification(rfqId) {
  try {
    const rfq = await prisma.rfq.findUnique({
      where: { id: rfqId },
      include: { items: true, files: true, user: { select: { email: true, firstName: true, lastName: true, phone: true } } },
    });
    if (!rfq) return { status: "FAILED", error: "RFQ not found" };
    const s = await getNotificationSettings();
    return sendWhatsApp({
      to: s.whatsapp.businessNumber,
      body: buildNewRfqMessage(rfq, { adminBaseUrl: s.publicBaseUrl }),
      messageType: "rfq.created",
      entityType: "Rfq",
      entityId: rfq.id,
    });
  } catch (e) {
    console.error("[WhatsApp] new RFQ notification failed:", e.message);
    return { status: "FAILED", error: e.message };
  }
}

// Reply buttons: WhatsApp allows 3, titles of at most 20 characters, a body of
// at most 1024. An optional image header must be a public HTTPS URL.
const MAX_REPLY_BUTTON_TITLE = 20;
const MAX_INTERACTIVE_BODY = 1024;
export const interactiveButtons = (body, list, { imageUrl = null } = {}) => ({
  type: "interactive",
  interactive: {
    type: "button",
    ...(imageUrl && /^https:\/\//.test(imageUrl) ? { header: { type: "image", image: { link: imageUrl } } } : {}),
    body: { text: body.slice(0, MAX_INTERACTIVE_BODY) },
    action: { buttons: list.slice(0, 3).map(([id, title]) => ({ type: "reply", reply: { id, title: title.slice(0, MAX_REPLY_BUTTON_TITLE) } })) },
  },
});
