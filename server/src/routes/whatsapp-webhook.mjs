// POST /api/v1/webhooks/kapso/whatsapp — Kapso phone-number webhook.
//
// Mounted BEFORE express.json(): the signature is an HMAC of the exact bytes
// Kapso sent, so the body must reach this handler unparsed.
//
//   - No KAPSO_WEBHOOK_SECRET → 503. An unsigned endpoint would let anyone
//     inject "customer" messages, so it refuses rather than trusting input.
//   - Bad signature → 401, nothing stored.
//   - Good signature → every event is stored before the 200 (Kapso retries a
//     non-200 after 10 s / 40 s / 90 s); the automatic reply runs afterwards so
//     the 10-second response budget never depends on the AI or the send API.
import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import { rateLimit } from "../middleware/rate-limit.mjs";
import { recordInboundMessage, replyToInbound, applyStatusEvent } from "../services/whatsapp-bot.mjs";
import { applyDeliveryStatus } from "../services/whatsapp-notify/queue.mjs";

const MAX_WEBHOOK_BYTES = "1mb";
const STATUS_EVENTS = new Set(["whatsapp.message.sent", "whatsapp.message.delivered", "whatsapp.message.read", "whatsapp.message.failed"]);

export function signatureValid(rawBody, signature, secret) {
  if (!secret || typeof signature !== "string") return false;
  const given = signature.trim().replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(given)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(given, "hex"));
}

/** One request may carry one event or a batch (array, or `{ data: [...] }`). */
function eventsOf(payload, headerEvent) {
  const items = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [payload];
  return items
    .filter((item) => item && typeof item === "object")
    .map((item) => ({ type: String(item.event || headerEvent || ""), data: item.data?.message ? item.data : item }));
}

async function handleEvent({ type, data }, replies) {
  if (type === "whatsapp.message.received") {
    const result = await recordInboundMessage(data);
    if (result.message) replies.push(result.conversation.id);
    return result.duplicate ? "duplicate" : result.ignored ? "ignored" : "stored";
  }
  if (STATUS_EVENTS.has(type)) {
    // Chat replies live in WhatsAppMessage; template notifications live in
    // NotificationDelivery. A status belongs to at most one of them.
    await applyStatusEvent(data);
    const failure = (data?.message?.kapso?.statuses ?? []).flatMap((x) => x?.errors ?? [])[0];
    await applyDeliveryStatus({
      providerMessageId: data?.message?.id,
      status: String(data?.message?.kapso?.status || "").toLowerCase(),
      error: failure ? `${failure.title || "failed"} (code ${failure.code})`.slice(0, 500) : null,
    });
    return "status";
  }
  return "ignored";
}

export function kapsoWebhookRouter() {
  const router = express.Router();
  router.post(
    "/",
    rateLimit({ windowMs: 60_000, max: 300, message: "Too many webhook requests" }),
    express.raw({ type: "*/*", limit: MAX_WEBHOOK_BYTES }),
    async (req, res) => {
      const secret = String(process.env.KAPSO_WEBHOOK_SECRET || "").trim();
      if (!secret) {
        console.error("[Kapso webhook] refused: KAPSO_WEBHOOK_SECRET is not set");
        return res.status(503).json({ success: false, error: "Webhook not configured" });
      }
      const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!signatureValid(raw, req.get("x-webhook-signature"), secret)) {
        console.warn(`[Kapso webhook] rejected: invalid signature (event ${req.get("x-webhook-event") || "?"})`);
        return res.status(401).json({ success: false, error: "Invalid signature" });
      }
      let payload;
      try {
        payload = JSON.parse(raw.toString("utf8"));
      } catch {
        // Signed but unparseable: retrying will not fix it, so acknowledge and log.
        console.error("[Kapso webhook] signed payload is not valid JSON");
        return res.status(200).json({ success: true, data: { processed: 0 } });
      }

      const replies = [];
      const outcomes = [];
      try {
        for (const event of eventsOf(payload, req.get("x-webhook-event"))) {
          outcomes.push(await handleEvent(event, replies));
        }
      } catch (e) {
        // Storage failed: a non-200 makes Kapso retry, and the wamid dedupe
        // makes that retry safe for the events that did get stored.
        console.error("[Kapso webhook] processing failed:", e.message);
        return res.status(500).json({ success: false, error: "Processing failed" });
      }
      res.status(200).json({ success: true, data: { processed: outcomes.length, outcomes } });

      for (const conversationId of new Set(replies)) {
        setImmediate(() => { replyToInbound(conversationId); });
      }
    },
  );
  return router;
}
